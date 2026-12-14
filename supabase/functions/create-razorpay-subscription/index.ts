// @ts-nocheck
// Supabase Edge Function: create-razorpay-subscription
// Creates a Razorpay recurring subscription for a restaurant organization

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const razorpaySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment secrets.');
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const token = authHeader.replace('Bearer ', '');
    const {
      data: { user },
      error: userError,
    } = await adminClient.auth.getUser(token);

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid user token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const organizationId = String(body.organization_id ?? '').trim();
    const planCode = String(body.plan_code ?? '').trim();
    const totalCount = Number(body.total_count ?? 12);

    if (!organizationId || !planCode) {
      return new Response(
        JSON.stringify({ error: 'organization_id and plan_code are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: platformSettings } = await adminClient
      .from('platform_settings')
      .select('razorpay_key_id')
      .eq('singleton_key', true)
      .maybeSingle();

    const razorpayKeyId =
      platformSettings?.razorpay_key_id || Deno.env.get('RAZORPAY_KEY_ID') || '';

    if (!razorpayKeyId || !razorpaySecret) {
      return new Response(
        JSON.stringify({
          error:
            'Razorpay credentials are not configured yet. Set Razorpay Key ID in Super Admin and RAZORPAY_KEY_SECRET in Supabase Edge Function secrets.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const [planRes, orgRes] = await Promise.all([
      adminClient.from('subscription_plans').select('*').eq('code', planCode).single(),
      adminClient.from('organizations').select('*').eq('id', organizationId).single(),
    ]);

    if (planRes.error || !planRes.data) {
      throw new Error(`Subscription plan "${planCode}" not found.`);
    }
    if (orgRes.error || !orgRes.data) {
      throw new Error('Organization not found.');
    }

    const plan = planRes.data;
    const org = orgRes.data;

    if (!plan.razorpay_plan_id) {
      throw new Error(
        `Plan "${plan.name}" does not have a Razorpay Plan ID configured in Super Admin yet.`
      );
    }

    const basicAuth = btoa(`${razorpayKeyId}:${razorpaySecret}`);
    const rzpResponse = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        plan_id: plan.razorpay_plan_id,
        total_count: totalCount,
        quantity: 1,
        customer_notify: 1,
        notes: {
          organization_id: org.id,
          brand_name: org.brand_name,
          plan_code: plan.code,
          user_id: user.id,
        },
      }),
    });

    const rzpData = await rzpResponse.json();
    if (!rzpResponse.ok) {
      throw new Error(rzpData?.error?.description || 'Razorpay subscription creation failed.');
    }

    await adminClient
      .from('organizations')
      .update({
        razorpay_subscription_id: rzpData.id,
      })
      .eq('id', org.id);

    return new Response(
      JSON.stringify({
        subscription_id: rzpData.id,
        razorpay_key_id: razorpayKeyId,
        plan_name: plan.name,
        amount_inr: plan.monthly_price_inr,
        short_url: rzpData.short_url ?? null,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});