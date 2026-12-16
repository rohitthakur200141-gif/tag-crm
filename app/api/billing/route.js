import { query } from '@/lib/db';
import { PLANS } from '@/lib/plans';
import { razorpayConfigured, testCheckoutAllowed } from '@/lib/billing';
import { route, json } from '@/lib/api';

export const GET = route(async ({ user }) => {
  const { rows: payments } = await query(
    `SELECT id, plan, seats, period, amount_paise AS "amountPaise", provider, paid_at AS "paidAt"
       FROM payments WHERE company_id = $1 AND status = 'paid' ORDER BY paid_at DESC LIMIT 50`,
    [user.companyId],
  );
  const { rows: [{ users }] } = await query('SELECT count(*)::int AS users FROM users WHERE company_id = $1', [user.companyId]);
  return json({
    access: user.access,
    plans: PLANS,
    payments,
    users,
    checkout: razorpayConfigured() ? 'razorpay' : testCheckoutAllowed() ? 'test' : 'unavailable',
  });
}, { anyPlan: true });
