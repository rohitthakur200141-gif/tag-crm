import { query } from '@/lib/db';
import { PLANS } from '@/lib/plans';
import { catchUpPayments, gateway, testCheckoutAllowed } from '@/lib/billing';
import { autopayInfo } from '@/lib/autopay';
import { cashfreeSandbox } from '@/lib/cashfree';
import { currentUser, isAdmin } from '@/lib/auth';
import { route, json } from '@/lib/api';

export const GET = route(async ({ user: signedIn }) => {
  // A payment that finished after the page was closed starts the plan now.
  let user = signedIn;
  if (isAdmin(user) && await catchUpPayments({ companyId: user.companyId })) user = await currentUser() ?? user;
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
    autopay: isAdmin(user) ? await autopayInfo(user) : null,
    users,
    checkout: gateway() ?? (testCheckoutAllowed() ? 'test' : 'unavailable'),
    testMode: gateway() === 'cashfree' ? cashfreeSandbox() : testCheckoutAllowed(),
  });
}, { anyPlan: true });
