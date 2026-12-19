export type Service = { id: string; name: string; category: string; description: string };
export type Address = {
  id: string;
  label: string;
  address: string;
  locality: string;
  latitude: number | null;
  longitude: number | null;
};
export type PricePreview = {
  available: boolean;
  currency: "INR";
  paymentMethod: "cash_on_completion";
  minTotalPaise: number | null;
  maxTotalPaise: number | null;
  partsIncluded: false;
};
export type Booking = {
  id: string;
  status: string;
  created_at?: string;
  scheduled_at: string | null;
  customer_note?: string;
  visit_price_paise: number;
  labor_estimate_paise: number;
  parts_estimate_paise: number | null;
  currency: string;
  payment_method: string;
  service_name: string;
  address_label: string;
  address_text?: string;
  locality: string;
  business_name?: string | null;
  quote_version?: string;
  customer_quote_accepted?: boolean;
  customer_rating?: number | null;
  customer_review?: string | null;
};
