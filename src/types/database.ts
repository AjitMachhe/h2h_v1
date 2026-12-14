export type PlanCode = 'micro' | 'starter' | 'growth' | 'business' | 'enterprise';

export type SubscriptionStatus = 'active' | 'grace_period' | 'expired' | 'suspended';

export type OrgRole =
  | 'super_admin'
  | 'hq_owner'
  | 'area_manager'
  | 'outlet_manager'
  | 'cashier'
  | 'chef'
  | 'captain'
  | 'rider';

export type OrderType = 'delivery' | 'pickup' | 'dine_in';

export type PaymentMethod = 'cod' | 'upi' | 'card' | 'online' | 'wallet';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'completed'
  | 'cancelled';

export interface PlanFeatures {
  qr_menu: boolean;
  table_ordering: 'none' | 'basic' | 'full';
  takeaway: boolean;
  online_website: 'none' | 'basic' | 'full';
  delivery_management: boolean;
  customer_db: 'basic' | 'advanced' | 'centralised';
  coupons_offers: boolean;
  loyalty_referral: boolean;
  kitchen_display: 'none' | 'basic' | 'advanced';
  billing_pos: 'none' | 'basic' | 'advanced';
  inventory: boolean;
  staff_permissions: 'owner' | 'basic' | 'advanced';
  sales_reports: 'basic' | 'advanced' | 'consolidated';
  multi_branch_reports: boolean;
  api_integrations: 'none' | 'limited' | 'custom';
}

export type FeatureKey = keyof PlanFeatures;

export interface SubscriptionPlan {
  id: string;
  code: PlanCode;
  name: string;
  monthly_price_inr: number | null;
  razorpay_plan_id: string | null;
  max_outlets: number;
  max_menu_items: number | null;
  max_monthly_orders: number | null;
  features: PlanFeatures;
  is_active: boolean;
  created_at: string;
}

export interface CustomLimitsOverride {
  max_outlets?: number | null;
  max_menu_items?: number | null;
  max_monthly_orders?: number | null;
  features?: Partial<PlanFeatures>;
}

export interface Organization {
  id: string;
  owner_id: string | null;
  brand_name: string;
  slug: string;
  logo_url: string | null;
  plan_code: PlanCode;
  subscription_status: SubscriptionStatus;
  razorpay_subscription_id: string | null;
  current_period_end: string | null;
  custom_limits_override: CustomLimitsOverride;
  is_suspended: boolean;
  created_at: string;
}

export interface Outlet {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  whatsapp_phone: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  fssai_number: string | null;
  is_pure_veg: boolean;
  is_marketplace_listed: boolean;
  is_accepting_orders: boolean;
  paused_until: string | null;
  cover_url: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
}

export interface OrganizationMember {
  id: string;
  organization_id: string;
  outlet_id: string | null;
  user_id: string;
  role: OrgRole;
  permissions: Record<string, boolean>;
  created_at: string;
}

export interface OutletSettings {
  id: string;
  outlet_id: string;
  zone_name: string;
  max_delivery_radius_km: number;
  min_order_amount: number;
  delivery_fee: number;
  tax_percent: number;
  accepts_delivery: boolean;
  accepts_pickup: boolean;
  accepts_dine_in: boolean;
  table_count: number;
  referral_enabled: boolean;
  referral_reward_type: 'percentage' | 'flat';
  referral_reward_value: number;
  referral_recurring: boolean;
  max_wallet_redemption_pct: number;
  updated_at: string;
}

export interface MenuCategory {
  id: string;
  organization_id: string;
  outlet_id: string | null;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface MenuVariant {
  id: string;
  name: string;
  price: number;
}

export interface MenuAddon {
  id: string;
  name: string;
  price: number;
}

export interface MenuItem {
  id: string;
  organization_id: string;
  outlet_id: string | null;
  category_id: string | null;
  name: string;
  description: string | null;
  base_price: number;
  variants: MenuVariant[];
  addons: MenuAddon[];
  image_url: string | null;
  is_veg: boolean;
  is_available: boolean;
  is_master_item: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Coupon {
  id: string;
  organization_id: string;
  outlet_id: string | null;
  code: string;
  description: string | null;
  discount_type: 'percentage' | 'flat';
  discount_value: number;
  max_discount_amount: number | null;
  min_order_amount: number;
  usage_limit: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Customer {
  id: string;
  organization_id: string;
  name: string | null;
  phone: string;
  referral_code: string;
  referred_by_customer_id: string | null;
  wallet_balance: number;
  total_earned: number;
  total_orders: number;
  total_spent: number;
  last_order_at: string | null;
  created_at: string;
}

export interface WalletTransaction {
  id: string;
  organization_id: string;
  outlet_id: string | null;
  customer_id: string;
  order_id: string | null;
  type: 'referral_bonus' | 'order_redemption' | 'admin_adjustment';
  amount: number;
  description: string | null;
  created_at: string;
}

export interface OrderItemSnapshot {
  menu_item_id: string;
  name: string;
  variant_name?: string | null;
  addon_names?: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  is_veg?: boolean;
}

export interface Order {
  id: string;
  organization_id: string;
  outlet_id: string;
  customer_id: string | null;
  referred_by_customer_id: string | null;
  assigned_rider_id: string | null;
  order_number: number;
  order_type: OrderType;
  table_number: string | null;
  delivery_address: string | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  delivery_distance_km: number | null;
  items: OrderItemSnapshot[];
  subtotal: number;
  tax_amount: number;
  delivery_fee: number;
  coupon_code: string | null;
  coupon_discount: number;
  wallet_discount: number;
  total_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  status: OrderStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryItem {
  id: string;
  organization_id: string;
  outlet_id: string;
  name: string;
  unit: string;
  current_stock: number;
  low_stock_threshold: number;
  cost_per_unit: number;
  updated_at: string;
}

export interface RecipeIngredient {
  id: string;
  menu_item_id: string;
  inventory_item_id: string;
  quantity_required: number;
}

export interface StaffMember {
  id: string;
  organization_id: string;
  outlet_id: string;
  user_id: string | null;
  full_name: string;
  role_title: string;
  phone: string | null;
  monthly_salary: number;
  joined_date: string;
  is_active: boolean;
  created_at: string;
}

export interface StaffAttendance {
  id: string;
  organization_id: string;
  outlet_id: string;
  staff_id: string;
  attendance_date: string;
  status: 'present' | 'half_day' | 'absent' | 'paid_leave';
  notes: string | null;
  created_at: string;
}

export interface StaffAdvance {
  id: string;
  organization_id: string;
  outlet_id: string;
  staff_id: string;
  advance_date: string;
  amount: number;
  notes: string | null;
  is_deducted: boolean;
  created_at: string;
}

export interface StaffPayroll {
  id: string;
  organization_id: string;
  outlet_id: string;
  staff_id: string;
  payroll_month: string;
  base_salary: number;
  days_present: number;
  gross_earned: number;
  advances_deducted: number;
  net_payable: number;
  payment_status: 'pending' | 'paid';
  paid_at: string | null;
  created_at: string;
}

export interface DailyExpense {
  id: string;
  organization_id: string;
  outlet_id: string;
  expense_date: string;
  category: string;
  description: string;
  amount: number;
  payment_mode: 'cash' | 'upi' | 'bank';
  recorded_by: string | null;
  created_at: string;
}

export interface CallSession {
  id: string;
  organization_id: string;
  outlet_id: string;
  order_id: string;
  caller_role: 'customer' | 'rider' | 'outlet_staff';
  receiver_role: 'customer' | 'rider' | 'outlet_staff';
  status: 'ringing' | 'connected' | 'ended' | 'missed' | 'declined';
  offer: RTCSessionDescriptionInit | null;
  answer: RTCSessionDescriptionInit | null;
  caller_ice: RTCIceCandidateInit[];
  receiver_ice: RTCIceCandidateInit[];
  created_at: string;
  ended_at: string | null;
}

export interface SubscriptionPayment {
  id: string;
  organization_id: string;
  plan_code: PlanCode;
  amount_inr: number;
  payment_gateway: string;
  razorpay_payment_id: string | null;
  razorpay_invoice_id: string | null;
  status: 'paid' | 'failed' | 'refunded';
  period_start: string | null;
  period_end: string | null;
  created_at: string;
}

export interface PlatformSettings {
  id: string;
  singleton_key: boolean;
  platform_name: string;
  razorpay_key_id: string | null;
  razorpay_webhook_secret: string | null;
  grace_period_days: number;
  default_trial_days: number;
  announcement_banner: string | null;
  announcement_active: boolean;
  updated_at: string;
}