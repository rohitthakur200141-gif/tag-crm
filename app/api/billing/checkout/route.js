import { randomUUID } from 'node:crypto';
import { query } from '@/lib/db';
import { PLANS, periodText, quote } from '@/lib/plans';
import { createRazorpayOrder, gateway, testCheckoutAllowed } from '@/lib/billing';
import { cashfreePhone, cashfreeProvider, cashfreeSandbox, createCashfreeOrder } from '@/lib/cashfree';
import { siteUrl } from '@/lib/site';
import { route, json, fail, readBody } from '@/lib/api';

// POST { plan: 'calling' | 'team', seats, period: 'month' | 'year', phone? } -> an order to pay.
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request);
  const price = quote(body?.plan, body?.seats, body?.period);
  if (!price) return fail('Choose a plan, number of users and billing period.');

  // Paying by hand as well would charge them twice.
  if (user.access.autopay) return fail('Auto-pay is on, so your plan renews by itself. To change your plan, cancel auto-pay first.', 409);

  const { rows: [{ users }] } = await query('SELECT count(*)::int AS users FROM users WHERE company_id = $1', [user.companyId]);
  if (price.seats < users) {
    return fail(price.plan === 'calling'
      ? `${PLANS.calling.name} is for one user, and your team has ${users}. Choose ${PLANS.team.name}, or remove teammates first.`
      : `Your team has ${users} users. Choose at least ${users} seats.`);
  }

  const receipt = `tag_${Date.now().toString(36)}`;
  let provider, orderId, session;
  if (gateway() === 'cashfree') {
    const phone = cashfreePhone(body.phone) ?? (body.phone ? null : cashfreePhone(user.phone));
    if (!phone) return json({ error: body.phone ? 'Enter a valid mobile number.' : 'Enter your mobile number to pay.', needPhone: true }, 422);
    provider = cashfreeProvider(); orderId = `tag_${randomUUID().replaceAll('-', '')}`;
    try {
      session = (await createCashfreeOrder({ orderId, paise: price.paise, user, phone, site: siteUrl(request), note: `TAG CRM ${PLANS[price.plan].name} plan, ${price.seats} users` })).payment_session_id;
    } catch (e) {
      console.error('checkout', e.message);
      return fail('The payment could not be started. No money was taken. Please try again in a minute.', 502);
    }
  } else if (gateway() === 'razorpay') {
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
    provider: session ? 'cashfree' : provider,
    orderId,
    ...(session ? { session, mode: cashfreeSandbox() ? 'sandbox' : 'production' } : {}),
    keyId: provider === 'razorpay' ? process.env.RAZORPAY_KEY_ID : null,
    amountPaise: price.paise,
    currency: 'INR',
    description: `${PLANS[price.plan].name} plan · ${price.seats} user${price.seats > 1 ? 's' : ''} · ${periodText(price.period)}`
      + (price.discountPercent ? ` · ${price.discountPercent}% team discount` : ''),
    prefill: { name: user.name, email: user.email },
  }, 201);
}, { auth: 'admin', anyPlan: true });
