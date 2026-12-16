import { randomUUID } from 'node:crypto';
import { query } from '@/lib/db';
import { PLANS, quote } from '@/lib/plans';
import { createRazorpayOrder, razorpayConfigured, testCheckoutAllowed } from '@/lib/billing';
import { route, json, fail, readBody } from '@/lib/api';

// POST { plan: 'calling' | 'team', seats, period: 'month' | 'year' } -> an order to pay.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const price = quote(body?.plan, body?.seats, body?.period);
  if (!price) return fail('Choose a plan, number of users and billing period.');

  const { rows: [{ users }] } = await query('SELECT count(*)::int AS users FROM users WHERE company_id = $1', [user.companyId]);
  if (price.seats < users) {
    return fail(price.plan === 'calling'
      ? `Calling is for one user, and your team has ${users}. Choose Team, or remove teammates first.`
      : `Your team has ${users} users. Choose at least ${users} seats.`);
  }

  const receipt = `tag_${Date.now().toString(36)}`;
  let provider, orderId;
  if (razorpayConfigured()) {
    const order = await createRazorpayOrder({ paise: price.paise, receipt, notes: { company: user.companyId, plan: price.plan } });
    provider = 'razorpay'; orderId = order.id;
  } else if (testCheckoutAllowed()) {
    provider = 'test'; orderId = `test_${randomUUID()}`;
  } else {
    return fail('Online payments are not set up yet. Please contact us to upgrade.', 503);
  }

  await query(
    `INSERT INTO payments (company_id, user_id, provider, provider_order_id, plan, seats, period, amount_paise)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [user.companyId, user.id, provider, orderId, price.plan, price.seats, price.period, price.paise],
  );
  return json({
    provider,
    orderId,
    keyId: provider === 'razorpay' ? process.env.RAZORPAY_KEY_ID : null,
    amountPaise: price.paise,
    currency: 'INR',
    description: `${PLANS[price.plan].name} plan · ${price.seats} user${price.seats > 1 ? 's' : ''} · ${price.period === 'year' ? '1 year' : '1 month'}`
      + (price.discountPercent ? ` · ${price.discountPercent}% team discount` : ''),
    prefill: { name: user.name, email: user.email },
  }, 201);
}, { auth: 'admin', anyPlan: true });
