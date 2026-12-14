// @ts-nocheck
// Supabase Edge Function: razorpay-webhook
// Verifies HMAC-SHA256 webhook signature, activates organization subscription,
// extends current_period_end, and logs payment in subscription_payments.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

async function verifyRazorpaySignature(
  rawBody: string,
  signature: string,
  secret: string
): Promise<boolean> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const hex = Array.from(new Uint8Array(signed))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex === signature;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature') ?? '';

    const { data: platformSettings } = await adminClient
      .from('platform_settings')
      .select('razorpay_webhook_secret')
      .eq('singleton_key', true)
      .maybeSingle();

    const webhookSecret =
      platformSettings?.razorpay_webhook_secret ||
      Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ||
      '';

    if (!webhookSecret || !signature) {
      return new Response(JSON.stringify({ error: 'Missing webhook secret or signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isValid = await verifyRazorpaySignature(rawBody, signature, webhookSecret);
    if (!isValid) {
      return new Response(JSON.stringify({ error: 'Invalid Razorpay signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payload = JSON.parse(rawBody);
    const event = String(payload.event ?? '');

    const subEntity = payload?.payload?.subscription?.entity;
    const payEntity = payload?.payload?.payment?.entity;
    const notes = subEntity?.notes || payEntity?.notes || {};

    const organizationId = notes.organization_id as string | undefined;
    const planCode = notes.plan_code as string | undefined;
    const rzpSubId = subEntity?.id as string | undefined;

    if (!organizationId && !rzpSubId) {
      return new Response(JSON.stringify({ received: true, ignored: 'No tenant metadata' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let orgQuery = adminClient.from('organizations').select('*');
    if (organizationId) {
      orgQuery = orgQuery.eq('id', organizationId);
    } else if (rzpSubId) {
      orgQuery = orgQuery.eq('razorpay_subscription_id', rzpSubId);
    }
    const { data: org } = await orgQuery.maybeSingle();

    if (!org) {
      return new Response(JSON.stringify({ received: true, ignored: 'Organization not found' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (
      event === 'subscription.charged' ||
      event === 'subscription.activated' ||
      event === 'payment.captured'
    ) {
      const targetPlanCode = planCode || org.plan_code;
      const periodStartUnix = subEntity?.current_start;
      const periodEndUnix = subEntity?.current_end;

      const periodStart = periodStartUnix
        ? new Date(periodStartUnix * 1000).toISOString()
        : new Date().toISOString();
      const periodEnd = periodEndUnix
        ? new Date(periodEndUnix * 1000).toISOString()
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      await adminClient
        .from('organizations')
        .update({
          plan_code: targetPlanCode,
          subscription_status: 'active',
          is_suspended: false,
          razorpay_subscription_id: rzpSubId ?? org.razorpay_subscription_id,
          current_period_end: periodEnd,
        })
        .eq('id', org.id);

      const amountInr = payEntity?.amount ? Number(payEntity.amount) / 100 : 0;

      if (amountInr > 0 || payEntity?.id) {
        await adminClient.from('subscription_payments').insert({
          organization_id: org.id,
          plan_code: targetPlanCode,
          amount_inr: amountInr,
          payment_gateway: 'razorpay',
          razorpay_payment_id: payEntity?.id ?? null,
          razorpay_invoice_id: payEntity?.invoice_id ?? null,
          status: 'paid',
          period_start: periodStart,
          period_end: periodEnd,
        });
      }
    } else if (event === 'subscription.halted' || event === 'subscription.cancelled') {
      await adminClient
        .from('organizations')
        .update({
          subscription_status: 'expired',
        })
        .eq('id', org.id);
    }

    return new Response(JSON.stringify({ received: true, event }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook processing failed';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});