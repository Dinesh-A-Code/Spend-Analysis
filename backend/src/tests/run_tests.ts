import { db, initDatabase } from '../db/database.js';
import { runSeed } from '../db/seed.js';
import { AuthService, normalizeIndianMobile } from '../services/auth.service.js';
import { AccountService } from '../services/account.service.js';
import { TransactionService } from '../services/transaction.service.js';
import { CategorizationService } from '../services/categorization.service.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { BudgetService } from '../services/budget.service.js';
import { InsightsEngineService } from '../services/insights_engine.service.js';
import { isValidDate, isValidPeriod } from '../utils/validation.js';
import { clientErrorMessage, BankAlreadyConnectedError } from '../utils/errors.js';
import { StatementImportService } from '../services/statementImport.service.js';
import { deriveMerchant, detectPaymentSource, findUpiReference } from '../services/narration.service.js';
import { PaymentAlertsService } from '../services/paymentAlerts.service.js';
import { todayInIndia } from '../utils/dates.js';
import { ManualEntryService, ManualEntryError } from '../services/manualEntry.service.js';
import jwt from 'jsonwebtoken';
import { type Response } from 'express';
import { authenticateToken, type AuthenticatedRequest } from '../middleware/auth.middleware.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string): void {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${testName} ${detail ? `(${detail})` : ''}`);
    failed++;
  }
}

async function runTestSuite(): Promise<void> {
  console.log('\n========================================');
  console.log('   TRACEIT MONEY BACKEND TEST SUITE    ');
  console.log('========================================\n');

  // Reset and seed database
  await runSeed();

  // -------------------------------------------------------------
  // 1. AUTHENTICATION & PROFILE TESTS
  // -------------------------------------------------------------
  console.log('\n--- 1. Authentication & Profile ---');
  
  // Test signup with new user
  try {
    const signupRes = await AuthService.signup({
      name: 'Rohan Mehta',
      email: 'rohan.mehta@finance.in',
      password: 'mypassword123',
      monthly_income: 60000,
      savings_target: 20000
    });
    assert(signupRes.user.id > 0 && signupRes.token.length > 20, 'AuthService.signup creates user and issues JWT');
    assert(signupRes.user.name === 'Rohan Mehta', 'AuthService.signup populates correct profile data');
  } catch (err) {
    assert(false, 'AuthService.signup should succeed', (err as Error).message);
  }

  // Test duplicate email rejection
  try {
    await AuthService.signup({
      name: 'Duplicate Rohan',
      email: 'rohan.mehta@finance.in',
      password: 'mypassword123'
    });
    assert(false, 'AuthService.signup duplicate email rejection failed');
  } catch (err) {
    assert((err as Error).message.includes('already exists'), 'AuthService.signup rejects duplicate email');
  }

  // Test short password rejection
  try {
    await AuthService.signup({
      name: 'Short Pass',
      email: 'short@finance.in',
      password: '123'
    });
    assert(false, 'AuthService.signup short password rejection failed');
  } catch (err) {
    assert((err as Error).message.includes('at least 6 characters'), 'AuthService.signup rejects password < 6 characters');
  }

  // Test valid login
  try {
    const loginRes = await AuthService.login({
      email: 'demo.user@finance.in',
      password: 'password123'
    });
    assert(loginRes.user.email === 'demo.user@finance.in' && loginRes.token.length > 20, 'AuthService.login authenticates demo user');
  } catch (err) {
    assert(false, 'AuthService.login should succeed', (err as Error).message);
  }

  // Test invalid login password
  try {
    await AuthService.login({
      email: 'demo.user@finance.in',
      password: 'wrongpassword'
    });
    assert(false, 'AuthService.login invalid password should fail');
  } catch (err) {
    assert((err as Error).message.includes('Invalid email or password'), 'AuthService.login rejects invalid password');
  }

  // Test profile retrieval and update
  try {
    const user = await AuthService.getUserProfile(1);
    assert(user.name === 'Amit Sharma', 'AuthService.getUserProfile returns correct name');

    const updated = await AuthService.updateUserProfile(1, { monthly_income: 50000 });
    assert(updated.monthly_income === 50000, 'AuthService.updateUserProfile updates income dynamically');
  } catch (err) {
    assert(false, 'Profile retrieval/update failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 2. CONNECTED ACCOUNTS & MOCK AA TESTS
  // -------------------------------------------------------------
  console.log('\n--- 2. Connected Accounts & Mock AA ---');

  // Sign up a dedicated second user for deleteFinancialData test
  let rohanUserId = 0;
  try {
    const rohanSignup = await AuthService.signup({
      name: 'Rohan Test',
      email: 'rohan.test.accounts@finance.in',
      password: 'password123'
    });
    rohanUserId = rohanSignup.user.id;
  } catch {
    // Rohan may already exist from a prior run — look up their ID
    const existing = await db.queryOne<{ id: number }>("SELECT id FROM users WHERE email = $1", ['rohan.test.accounts@finance.in']);
    rohanUserId = existing?.id ?? 0;
  }

  try {
    const accounts = await AccountService.getAccounts(1);
    assert(accounts.length >= 1, 'AccountService.getAccounts returns user accounts');
    assert(accounts[0].consent_granted === 1, 'AccountService initial account has consent_granted = 1');
    assert(accounts[0].consent_id.startsWith('CNS-MOCK'), 'AccountService consent_id is formatted properly');

    // One bank per user: user 1 already has a bank, so a second connection is refused
    let secondBankRefused = false;
    try {
      await AccountService.connectMockAccount(1, 'ICICI Bank');
    } catch (e) {
      secondBankRefused = e instanceof BankAlreadyConnectedError;
    }
    assert(secondBankRefused, 'AccountService refuses a second bank while one is already connected');

    // Once the first bank is disconnected, a different one can be connected
    const firstBank = accounts[0];
    await AccountService.revokeConsent(1, firstBank.id);
    const iciciAccount = await AccountService.connectMockAccount(1, 'ICICI Bank');
    assert(iciciAccount.institution_name.includes('ICICI Bank'), 'AccountService.connectMockAccount connects ICICI Bank');
    assert(iciciAccount.consent_granted === 1, 'AccountService.connectMockAccount sets consent_granted = 1');

    // Verify connecting a second account does not duplicate transactions (idempotent ingestion)
    const user1TxRow = await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM transactions WHERE user_id = $1', [1]);
    const user1TxCount = Number(user1TxRow?.c ?? 0);
    assert(user1TxCount === 18, `AccountService idempotency: user 1 retains exactly 18 transactions (Got: ${user1TxCount})`);

    // Revoke Consent
    const revoked = await AccountService.revokeConsent(1, iciciAccount.id);
    assert(revoked.consent_granted === 0, 'AccountService.revokeConsent sets consent_granted = 0');
    // Put user 1's original bank back so later tests see the seeded state
    await db.query('UPDATE connected_accounts SET consent_granted = 1 WHERE id = $1', [firstBank.id]);

    // Verify revoking consent does NOT delete financial data (user 1 still has 18 transactions)
    const user1TxAfterRevokeRow = await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM transactions WHERE user_id = $1', [1]);
    const user1TxCountAfterRevoke = Number(user1TxAfterRevokeRow?.c ?? 0);
    assert(user1TxCountAfterRevoke === 18, 'AccountService: Revoke consent does NOT delete historical financial transactions');

    // Clear Financial Data for Rohan test user (dynamic ID)
    assert(rohanUserId > 0, 'Test setup: Rohan test user exists for deleteFinancialData test');
    const rohanAccount = await AccountService.connectMockAccount(rohanUserId, 'State Bank of India (SBI)');
    assert(rohanAccount.institution_name.includes('State Bank'), 'AccountService: Rohan SBI account connected');
    const deleteRes = await AccountService.deleteFinancialData(rohanUserId);
    assert(deleteRes.success && deleteRes.deletedCount.transactions > 0, 'AccountService.deleteFinancialData purges user financial records');
    const rohanAccountsAfter = await AccountService.getAccounts(rohanUserId);
    assert(rohanAccountsAfter.length === 0, 'AccountService.deleteFinancialData leaves zero connected accounts');

    // Verify Rohan auth user still exists in database
    const rohanUserRecord = await db.queryOne<{ email: string }>('SELECT email FROM users WHERE id = $1', [rohanUserId]);
    assert(rohanUserRecord !== undefined && rohanUserRecord.email === 'rohan.test.accounts@finance.in', 'AccountService.deleteFinancialData preserves user authentication credentials in users table');

    // Verify User 1 data is completely untouched by Rohan deletion
    const user1TxAfterRohanRow = await db.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM transactions WHERE user_id = $1', [1]);
    const user1TxCountAfterRohanDelete = Number(user1TxAfterRohanRow?.c ?? 0);
    assert(user1TxCountAfterRohanDelete === 18, 'Data isolation: Deleting one user data does NOT delete another user financial data');
  } catch (err) {
    assert(false, 'AccountService test failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 3. DETERMINISTIC CATEGORIZATION TESTS
  // -------------------------------------------------------------
  console.log('\n--- 3. Deterministic Categorization ---');
  
  assert(CategorizationService.categorize('Swiggy') === 'Food', 'Categorization: Swiggy -> Food');
  assert(CategorizationService.categorize('Zomato Order') === 'Food', 'Categorization: Zomato -> Food');
  assert(CategorizationService.categorize('Local Tea Shop') === 'Food', 'Categorization: Local Tea Shop -> Food');
  assert(CategorizationService.categorize('Uber Trip') === 'Transport', 'Categorization: Uber -> Transport');
  assert(CategorizationService.categorize('Ola Cabs') === 'Transport', 'Categorization: Ola Cabs -> Transport');
  assert(CategorizationService.categorize('Amazon India') === 'Shopping', 'Categorization: Amazon -> Shopping');
  assert(CategorizationService.categorize('Myntra Apparel') === 'Shopping', 'Categorization: Myntra -> Shopping');
  assert(CategorizationService.categorize('BESCOM Electricity') === 'Bills', 'Categorization: BESCOM -> Bills');
  assert(CategorizationService.categorize('Zerodha Broking') === 'Investments', 'Categorization: Zerodha -> Investments');
  assert(CategorizationService.categorize('Netflix Monthly') === 'Subscriptions', 'Categorization: Netflix -> Subscriptions');
  assert(CategorizationService.categorize('Random Merchant XYZ') === 'Other', 'Categorization: Unknown Merchant -> Other fallback');

  // -------------------------------------------------------------
  // 4. TRANSACTION QUERY & DETAIL TESTS
  // -------------------------------------------------------------
  console.log('\n--- 4. Transaction Management ---');
  
  try {
    // Re-seed to ensure demo user 1 has clean test dataset
    await runSeed();

    // Query Daily Transactions
    const dailyRes = await TransactionService.getTransactions(1, { period: 'daily', date: '2026-08-31' });
    assert(dailyRes.totalCount === 6, 'TransactionService daily filter returns 6 transactions for 2026-08-31');
    // Filter by Monthly Period (August 2026)
    const monthlyRes = await TransactionService.getTransactions(1, { period: 'monthly', date: '2026-08-31', type: 'Debit' });
    assert(monthlyRes.totalCount === 13, `TransactionService monthly filter returns 13 debit records (Got: ${monthlyRes.totalCount})`);
    assert(monthlyRes.totalAmount === 12700, `TransactionService monthly sum equals ₹12,700 (Got: ${monthlyRes.totalAmount})`);

    // Filter by Payment Source: Google Pay
    const gpayRes = await TransactionService.getTransactions(1, { payment_source: 'Google Pay', period: 'daily', date: '2026-08-31' });
    assert(gpayRes.totalCount === 4, 'TransactionService Google Pay filter returns 4 records');
    assert(gpayRes.totalAmount === 520, `TransactionService Google Pay sum equals ₹520 (Got: ${gpayRes.totalAmount})`);

    // Filter by Payment Source: PhonePe
    const phonePeRes = await TransactionService.getTransactions(1, { payment_source: 'PhonePe', period: 'daily', date: '2026-08-31' });
    assert(phonePeRes.totalCount === 1, 'TransactionService PhonePe filter returns 1 record');
    assert(phonePeRes.totalAmount === 430, `TransactionService PhonePe sum equals ₹430 (Got: ${phonePeRes.totalAmount})`);

    // Filter by Payment Source: Paytm
    const paytmRes = await TransactionService.getTransactions(1, { payment_source: 'Paytm', period: 'daily', date: '2026-08-31' });
    assert(paytmRes.totalCount === 1, 'TransactionService Paytm filter returns 1 record');
    assert(paytmRes.totalAmount === 290, `TransactionService Paytm sum equals ₹290 (Got: ${paytmRes.totalAmount})`);

    // Search filter
    const searchRes = await TransactionService.getTransactions(1, { search: 'Swiggy' });
    assert(searchRes.totalCount >= 1 && searchRes.transactions[0].merchant === 'Swiggy', 'TransactionService search filter finds Swiggy');

    // Transaction detail with joined account info
    const detail = await TransactionService.getTransactionById(1, dailyRes.transactions[0].id);
    assert(detail !== undefined && detail.institution_name !== undefined, 'TransactionService.getTransactionById enriches account metadata');
  } catch (err) {
    assert(false, 'TransactionService tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 5. ANALYTICS & CALCULATION INTEGRITY TESTS
  // -------------------------------------------------------------
  console.log('\n--- 5. Analytics & Calculation Integrity ---');
  
  try {
    // Test Daily UPI Analysis
    const upiDaily = await AnalyticsService.getUPIAnalysis(1, 'daily', '2026-08-31');
    assert(upiDaily.total_spending === 1240, `AnalyticsService Daily Total Spending: ₹${upiDaily.total_spending} (Expected: ₹1240)`);
    assert(upiDaily.upi_source_breakdown['Google Pay'] === 520, `AnalyticsService GPay Total: ₹${upiDaily.upi_source_breakdown['Google Pay']} (Expected: ₹520)`);
    assert(upiDaily.upi_source_breakdown['PhonePe'] === 430, `AnalyticsService PhonePe Total: ₹${upiDaily.upi_source_breakdown['PhonePe']} (Expected: ₹430)`);
    assert(upiDaily.upi_source_breakdown['Paytm'] === 290, `AnalyticsService Paytm Total: ₹${upiDaily.upi_source_breakdown['Paytm']} (Expected: ₹290)`);
    assert(upiDaily.upi_source_breakdown['Unknown/Other'] === 0, `AnalyticsService Unknown/Other Total: ₹${upiDaily.upi_source_breakdown['Unknown/Other']} (Expected: ₹0)`);

    // Mathematical Sum Reconcile
    const sum = upiDaily.upi_source_breakdown['Google Pay'] +
                upiDaily.upi_source_breakdown['PhonePe'] +
                upiDaily.upi_source_breakdown['Paytm'] +
                upiDaily.upi_source_breakdown['Unknown/Other'];
    assert(sum === 1240, `Reconciled Integrity: 520 + 430 + 290 + 0 = ${sum} === 1240`);

    // Period bounds are returned so the dashboard can label and chart the period
    assert(upiDaily.startDate === '2026-08-31' && upiDaily.endDate === '2026-08-31', `Daily period bounds: ${upiDaily.startDate} – ${upiDaily.endDate}`);
    const upiMonthly = await AnalyticsService.getUPIAnalysis(1, 'monthly', '2026-08-31');
    assert(upiMonthly.startDate === '2026-08-01' && upiMonthly.endDate === '2026-08-31', `Monthly period bounds: ${upiMonthly.startDate} – ${upiMonthly.endDate}`);

    // Test Monthly Summary
    const monthlySummary = await AnalyticsService.getSummary(1, 'monthly', '2026-08-31');
    assert(monthlySummary.total_income === 45000, `AnalyticsService Monthly Income: ₹${monthlySummary.total_income} (Expected: ₹45,000)`);
    assert(monthlySummary.total_expenses === 12700, `AnalyticsService Monthly Expenses: ₹${monthlySummary.total_expenses} (Expected: ₹12,700)`);
    assert(monthlySummary.savings === 32300, `AnalyticsService Monthly Savings: ₹${monthlySummary.savings} (Expected: ₹32,300)`);
    assert(monthlySummary.savings_rate > 0.70, `AnalyticsService Savings Rate: ${(monthlySummary.savings_rate * 100).toFixed(1)}%`);

    // Test Category Totals for August 2026
    assert(monthlySummary.category_breakdown['Food'] === 4500, `Category Food Total: ₹${monthlySummary.category_breakdown['Food']} (Expected: ₹4,500)`);
    assert(monthlySummary.category_breakdown['Shopping'] === 3200, `Category Shopping Total: ₹${monthlySummary.category_breakdown['Shopping']} (Expected: ₹3,200)`);
    assert(monthlySummary.category_breakdown['Transport'] === 1800, `Category Transport Total: ₹${monthlySummary.category_breakdown['Transport']} (Expected: ₹1,800)`);
    assert(monthlySummary.category_breakdown['Entertainment'] === 1200, `Category Entertainment Total: ₹${monthlySummary.category_breakdown['Entertainment']} (Expected: ₹1,200)`);
    assert(monthlySummary.category_breakdown['Bills'] === 2000, `Category Bills Total: ₹${monthlySummary.category_breakdown['Bills']} (Expected: ₹2,000)`);

    // Historical Trends
    const trends = await AnalyticsService.getMonthlyTrends(1);
    assert(trends.length >= 5, `AnalyticsService Monthly Trends returned ${trends.length} months`);
    const jan = trends.find(t => t.month === 1 && t.year === 2026);
    assert(jan?.total_expenses === 15000, `January 2026 expenses: ₹${jan?.total_expenses} (Expected: ₹15,000)`);
  } catch (err) {
    assert(false, 'AnalyticsService tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 6. BUDGET SERVICE TESTS
  // -------------------------------------------------------------
  console.log('\n--- 6. Budget Service ---');
  
  try {
    const budgetOverview = await BudgetService.getBudgets(1, '2026-08-31');
    assert(budgetOverview.categories.length === 5, `BudgetService returns 5 configured categories (Got: ${budgetOverview.categories.length})`);
    assert(budgetOverview.total_spent === 12700, `BudgetService total_spent reconciles to ₹12,700 (Got: ${budgetOverview.total_spent})`);

    const foodBudget = budgetOverview.categories.find(c => c.category === 'Food')!;
    assert(foodBudget.limit_amount === 4000, 'Food Budget Limit is ₹4,000');
    assert(foodBudget.actual_spent === 4500, `Food Actual Spent is ₹4,500 (Got: ${foodBudget.actual_spent})`);
    assert(foodBudget.variance === -500, `Food Variance is -₹500 (Got: ${foodBudget.variance})`);
    assert(foodBudget.status === 'over_budget', 'Food Status is over_budget');

    const transportBudget = budgetOverview.categories.find(c => c.category === 'Transport')!;
    assert(transportBudget.limit_amount === 2000, 'Transport Budget Limit is ₹2,000');
    assert(transportBudget.actual_spent === 1800, `Transport Actual Spent is ₹1,800 (Got: ${transportBudget.actual_spent})`);
    assert(transportBudget.variance === 200, `Transport Variance is ₹200 (Got: ${transportBudget.variance})`);
    assert(transportBudget.status === 'under_budget', 'Transport Status is under_budget');

    // Update budget limit
    const updatedFood = await BudgetService.setBudget(1, 'Food', 5000);
    assert(updatedFood.limit_amount === 5000 && updatedFood.status === 'under_budget', 'BudgetService.setBudget updates limit and recomputes status');
  } catch (err) {
    assert(false, 'BudgetService tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 7. AI INSIGHTS ENGINE HEURISTICS TESTS
  // -------------------------------------------------------------
  console.log('\n--- 7. AI Insights Engine Heuristics ---');
  
  try {
    // Reset seed to test fresh deterministic calculations
    await runSeed();

    const freshInsights = await InsightsEngineService.recalculateInsights(1, '2026-08-31');
    assert(freshInsights.length > 0, `InsightsEngine generated ${freshInsights.length} grounded insights`);

    // Verify Rule E: Budget envelope violation alert
    const budgetAlert = freshInsights.find(i => i.insight_text.includes('exceeded your Food spending plan'));
    assert(budgetAlert !== undefined && budgetAlert.insight_type === 'Alert', 'Rule E: Exceeded Food spending plan alert generated');

    // Verify Rule D: Food delivery savings recommendation
    const foodRec = freshInsights.find(i => i.insight_text.includes('reducing your food-delivery expenses'));
    assert(foodRec !== undefined && foodRec.insight_type === 'Recommendation', 'Rule D: Food-delivery savings recommendation generated');

    // Verify Rule F: UPI App dominance (>30%)
    const upiDominance = freshInsights.find(i => i.insight_text.includes('accounted for') && i.insight_text.includes('UPI spending'));
    assert(upiDominance !== undefined && upiDominance.insight_type === 'Pattern', 'Rule F: UPI app dominance pattern generated');

    // Verify Rule F (Daily): Grounded Daily GPay observation (₹520)
    const dailyGPayInsight = freshInsights.find(i => i.insight_text.includes('₹520 through Google Pay today'));
    assert(dailyGPayInsight !== undefined && dailyGPayInsight.insight_type === 'Alert', 'Rule F (Daily): "You spent ₹520 through Google Pay today" generated');

    // Test Dismiss Insight
    if (freshInsights.length > 0) {
      const insightToDismiss = freshInsights[0];
      const dismissed = await InsightsEngineService.dismissInsight(1, insightToDismiss.id);
      assert(dismissed, 'InsightsEngineService.dismissInsight marks insight as dismissed');
      const activeAfter = await InsightsEngineService.getInsights(1);
      assert(!activeAfter.some(i => i.id === insightToDismiss.id), 'Dismissed insight suppressed from active feed');
    }
  } catch (err) {
    assert(false, 'InsightsEngineService tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 8. REQUEST INPUT VALIDATION
  // -------------------------------------------------------------
  console.log('\n--- 8. Request Input Validation ---');
  assert(isValidDate('2026-08-31'), 'isValidDate accepts YYYY-MM-DD');
  assert(!isValidDate('not-a-date'), 'isValidDate rejects text');
  assert(!isValidDate('2026-02-30'), 'isValidDate rejects impossible calendar dates');
  assert(!isValidDate('2026-8-31'), 'isValidDate rejects non-padded dates');
  assert(isValidPeriod('daily') && isValidPeriod('weekly') && isValidPeriod('monthly'), 'isValidPeriod accepts daily/weekly/monthly');
  assert(!isValidPeriod('bogus') && !isValidPeriod('all'), 'isValidPeriod rejects unknown periods and "all" by default');
  assert(isValidPeriod('all', true), 'isValidPeriod accepts "all" when allowed');

  // -------------------------------------------------------------
  // 9. CLIENT-FACING ERROR MESSAGES
  // -------------------------------------------------------------
  console.log('\n--- 9. Client-Facing Error Messages ---');
  const originalConsoleError = console.error;
  console.error = () => {}; // the helper logs internal errors; keep test output clean
  try {
    assert(
      clientErrorMessage(new Error('Cannot synchronize: Consent for this account has been revoked.'), 'Failed.') ===
        'Cannot synchronize: Consent for this account has been revoked.',
      'clientErrorMessage passes through intended service messages'
    );
    const pgError = Object.assign(new Error('column "provider_id" of relation "connected_accounts" does not exist'), { code: '42703' });
    assert(clientErrorMessage(pgError, 'Failed to connect.') === 'Failed to connect.', 'clientErrorMessage hides database errors (have a code)');
    const netError = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { code: 'ECONNREFUSED' });
    assert(clientErrorMessage(netError, 'Failed.') === 'Failed.', 'clientErrorMessage hides network errors');
    assert(clientErrorMessage(new TypeError("Cannot read properties of undefined (reading 'id')"), 'Failed.') === 'Failed.', 'clientErrorMessage hides programming errors');
    assert(clientErrorMessage('a string', 'Failed.') === 'Failed.', 'clientErrorMessage hides non-Error values');
  } finally {
    console.error = originalConsoleError;
  }

  // -------------------------------------------------------------
  // 10. LOGOUT REVOKES THE TOKEN
  // -------------------------------------------------------------
  console.log('\n--- 10. Logout Token Revocation ---');
  try {
    const { token } = await AuthService.login({ email: 'demo.user@finance.in', password: 'password123' });
    const payload = jwt.decode(token) as { jti?: string; exp?: number };
    assert(typeof payload.jti === 'string' && payload.jti.length > 0, 'Issued tokens carry a unique jti');
    const second = jwt.decode((await AuthService.login({ email: 'demo.user@finance.in', password: 'password123' })).token) as { jti?: string };
    assert(second.jti !== payload.jti, 'Each login gets a different jti');

    const callMiddleware = (bearer: string) =>
      new Promise<number>((resolve) => {
        const req = { headers: { authorization: `Bearer ${bearer}` } } as unknown as AuthenticatedRequest;
        const res = { status: (code: number) => ({ json: () => resolve(code) }) } as unknown as Response;
        void authenticateToken(req, res, () => resolve(200));
      });

    assert((await callMiddleware(token)) === 200, 'Token is accepted before logout');
    await AuthService.revokeToken(payload.jti!, payload.exp!);
    assert(await AuthService.isTokenRevoked(payload.jti!), 'Revoked jti is recorded');
    assert((await callMiddleware(token)) === 401, 'Token is rejected after logout');
    assert(!(await AuthService.isTokenRevoked(second.jti!)), "Other sessions' tokens stay valid");
  } catch (err) {
    assert(false, 'Token revocation tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 11. RE-SYNC DOES NOT DUPLICATE LEGACY TRANSACTIONS
  // -------------------------------------------------------------
  console.log('\n--- 11. Legacy Transaction De-duplication ---');
  try {
    const legacyUser = await AuthService.signup({ name: 'Legacy Sync', email: `legacy.sync.${Date.now()}@example.com`, password: 'Str0ng!Pass1' });
    const legacyUserId = legacyUser.user.id;
    const account = await AccountService.connectMockAccount(legacyUserId, 'HDFC Bank');
    const before = await db.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM transactions WHERE account_id = $1', [account.id]);
    // Rows saved before external IDs existed have none.
    await db.query('UPDATE transactions SET external_transaction_id = NULL WHERE account_id = $1', [account.id]);
    const sync = await AccountService.syncAccountData(legacyUserId, account.id);
    const after = await db.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM transactions WHERE account_id = $1', [account.id]);
    assert(Number(before?.count) > 0, 'Legacy account has transactions', `${before?.count}`);
    assert(sync.insertedCount === 0, 'Re-sync inserts no copies of legacy transactions', `inserted ${sync.insertedCount}`);
    assert(Number(after?.count) === Number(before?.count), 'Transaction count unchanged after re-sync', `${before?.count} → ${after?.count}`);
  } catch (err) {
    assert(false, 'Legacy de-duplication tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // 12. PROFILE EDITING
  // -------------------------------------------------------------
  console.log('\n--- 12. Profile Editing ---');
  const rejects = async (fn: () => Promise<unknown>, message: string): Promise<boolean> => {
    try { await fn(); return false; } catch (e) { return (e as Error).message === message; }
  };
  try {
    for (const input of ['9876543210', '09876543210', '+91 98765 43210', '91-98765-43210', ' +919876543210 ']) {
      assert(normalizeIndianMobile(input) === '+919876543210', `Mobile "${input}" is normalised to +919876543210`);
    }
    assert(normalizeIndianMobile('') === null, 'Empty mobile clears the number');
    const badMobile = 'Please enter a valid 10-digit mobile number.';
    for (const input of ['12345', '5876543210', '98765432101', 'abc9876543210']) {
      assert(await rejects(async () => normalizeIndianMobile(input), badMobile), `Mobile "${input}" is rejected`);
    }

    const stamp = Date.now();
    const password = 'Str0ng!Pass1';
    const profileUser = await AuthService.signup({ name: 'Profile Edit', email: `profile.${stamp}@example.com`, password });
    const otherUser = await AuthService.signup({ name: 'Other Person', email: `other.${stamp}@example.com`, password });
    const id = profileUser.user.id;
    assert(profileUser.user.phone === null, 'New accounts have no mobile number');

    const updated = await AuthService.updateUserProfile(id, { name: '  Priya Nair ', phone: '98765 43210', monthly_income: '85000', savings_target: 15000 });
    assert(updated.name === 'Priya Nair' && updated.phone === '+919876543210' && updated.monthly_income === 85000 && updated.savings_target === 15000,
      'Name, mobile, income and savings target are saved', JSON.stringify(updated));
    assert((await AuthService.getUserProfile(id)).phone === '+919876543210', 'Saved mobile is returned by the profile');

    const kept = await AuthService.updateUserProfile(id, { savings_target: 20000 });
    assert(kept.name === 'Priya Nair' && kept.phone === '+919876543210' && kept.savings_target === 20000, 'Fields not sent are left unchanged');

    assert(await rejects(() => AuthService.updateUserProfile(id, { name: '   ' }), 'Name is required.'), 'Blank name is rejected');
    assert(await rejects(() => AuthService.updateUserProfile(id, { monthly_income: 'abc' }), 'Monthly income must be a number of 0 or more.'), 'Non-numeric income is rejected');
    assert(await rejects(() => AuthService.updateUserProfile(id, { savings_target: -5 }), 'Savings target must be a number of 0 or more.'), 'Negative savings target is rejected');
    assert(await rejects(() => AuthService.updateUserProfile(id, { phone: '12345' }), badMobile), 'Invalid mobile is rejected on save');

    const needPassword = 'Enter your current password to change your email.';
    const newEmail = `priya.${stamp}@example.com`;
    assert(await rejects(() => AuthService.updateUserProfile(id, { email: newEmail }), needPassword), 'Email change without password is rejected');
    assert(await rejects(() => AuthService.updateUserProfile(id, { email: newEmail, current_password: 'wrong-pass' }), needPassword), 'Email change with wrong password is rejected');
    assert(await rejects(() => AuthService.updateUserProfile(id, { email: otherUser.user.email, current_password: password }), 'An account with this email already exists.'), 'Email already used by another account is rejected');
    assert(await rejects(() => AuthService.updateUserProfile(id, { email: 'not-an-email', current_password: password }), 'Please provide a valid email address.'), 'Malformed email is rejected');
    const sameEmail = await AuthService.updateUserProfile(id, { email: profileUser.user.email.toUpperCase() });
    assert(sameEmail.email === profileUser.user.email, 'Re-sending the current email needs no password');

    const moved = await AuthService.updateUserProfile(id, { email: ` ${newEmail.toUpperCase()} `, current_password: password });
    assert(moved.email === newEmail, 'Email changes with the correct password');
    const relogin = await AuthService.login({ email: newEmail, password });
    assert(relogin.user.id === id && relogin.user.phone === '+919876543210', 'User can log in with the new email; login returns the mobile');
    assert(await rejects(() => AuthService.login({ email: profileUser.user.email, password }), 'Invalid email or password.'), 'Old email no longer logs in');

    const cleared = await AuthService.updateUserProfile(id, { phone: '' });
    assert(cleared.phone === null, 'Mobile number can be removed');
  } catch (err) {
    assert(false, 'Profile editing tests failed', (err as Error).message);
  }


  // -------------------------------------------------------------
  // STATEMENT IMPORT
  // -------------------------------------------------------------
  console.log('\n--- Statement Import ---');
  try {
    assert(deriveMerchant('UPI/DR/412345678901/SWIGGY/YESB/swiggy@yesb/Payment') === 'Swiggy', 'deriveMerchant reads the merchant from a slash-style UPI narration');
    assert(deriveMerchant('UPI-ZOMATO-zomato@ybl-YESB0YBLUPI-412345-UPI') === 'Zomato', 'deriveMerchant reads the merchant from a dash-style UPI narration');
    assert(deriveMerchant('12345678') === 'Statement transaction', 'deriveMerchant falls back when there is no readable name');
    for (const [text, merchant] of [
      ['TO TRANSFER-UPI/DR/533955868862/ZOMATO LIM/YESB/zomato-ord/UPI--', 'Zomato'],
      ['UPI/533660322323/Payment from Ph/ravikumar.s91@okhdfcbank/HDFC BANK', 'Ravikumar'],
      ['UPI/917600000011/ BILLDESKTEZ/BILLDESK.TNEB@ICICI/ICIC0000555/ 0000XX00TEST/UPI/', 'TNEB'],
      ['UPI/917400000022/ 00000000000012345/KUMARMANI@OKSBI/ KUMARMANI S/SBIN0000001/MONTHLY PASS/', 'Kumarmani S'],
      ['MMT/IMPS/533712345678/room rent/S RAMANATH/SBIN0000001', 'S Ramanath'],
      ['POS 512967XXXXXX4021 CROMA ELECTRONICS', 'Croma'],
      ['ATM WITHDRAWAL SELF-SWITCH AT NFS 10:20:30/916700000033', 'ATM cash'],
      ['Paid to Sri Murugan Tea Stall · paytmqr281005@paytm', 'Sri Murugan Tea Stall']
    ]) assert(deriveMerchant(text) === merchant, `deriveMerchant reads "${merchant}"`, deriveMerchant(text));

    // The UPI ID belongs to whoever is paid, so it must never decide which app the user paid with
    assert(detectPaymentSource('UPI-RAVI-ravi@ybl-YESB-412345678901-UPI') === 'Unknown/Other', 'A payee with a PhonePe UPI ID does not make it a PhonePe payment');
    assert(detectPaymentSource('UPI/DR/412345678901/TEA STALL/PYTM/paytmqr281@paytm/UPI') === 'Unknown/Other', 'A Paytm shop QR does not make it a Paytm payment');
    assert(detectPaymentSource('UPI-GOOGLE PLAY-playstore@axisbank-UTIB') === 'Unknown/Other', 'Buying from Google Play does not make it a Google Pay payment');
    assert(detectPaymentSource('UPI-TEA STALL-paytmqr281@paytm-PYTM-412345678901-PAYMENT FROM PHONE') === 'PhonePe', "PhonePe's own remark is recognised even when the bank cuts it short");
    assert(detectPaymentSource('UPI/SWIGGY/412345678901/Sent using Payt') === 'Paytm', "Paytm's own remark is recognised");
    assert(detectPaymentSource('UPI/CR/412345678901/RAVI/HDFC/Payment from PhonePe', 'Credit') === 'Unknown/Other', "The sender's app is not the user's app");
    assert(findUpiReference('UPI/917400000022/ 600000001/X@OKSBI/', '2019-06-23') === '917400000022', 'The UPI reference is found');
    assert(findUpiReference('UPI-A-919876543210@ybl-000401504021-533512345678-UPI', '2025-12-01') === '533512345678', 'A phone or account number is not taken for the reference');
    for (const [name, category] of [['Vijay Services', 'Other'], ['Coca Cola Vending', 'Other'], ['Steamboat Rental', 'Other'], ['Apollo Medical Stores', 'Health'], ['Amazon Prime', 'Subscriptions'], ['Jio Mart', 'Food'], ['Lakshmi Stores', 'Shopping'], ['Vi Prepaid', 'Bills']]) {
      assert(CategorizationService.categorize(name) === category, `"${name}" is ${category}`, CategorizationService.categorize(name));
    }

    const stmtUser = await AuthService.signup({ name: 'Statement User', email: 'statement.user@finance.in', password: 'mypassword123', phone: '9876543210' });
    const uid = stmtUser.user.id;
    assert((await StatementImportService.getSummary(uid)) === null, 'Summary is null before any statement is uploaded');

    const rows = [
      { date: '2025-04-03', description: 'UPI/DR/1/SWIGGY/YESB/swiggy@yesb/Payment', amount: 450, type: 'Debit' as const, occurrence: 0 },
      { date: '2025-04-03', description: 'UPI/DR/1/SWIGGY/YESB/swiggy@yesb/Payment', amount: 450, type: 'Debit' as const, occurrence: 1 },
      { date: '2025-04-10', description: 'AMAZON PAY INDIA', amount: 1299.5, type: 'Debit' as const, occurrence: 0 },
      { date: '2025-05-01', description: 'SALARY ACME CORP', amount: 50000, type: 'Credit' as const, occurrence: 0 },
      { date: '2025-13-45', description: 'bad date', amount: 10, type: 'Debit' as const },
      { date: '2025-05-02', description: 'negative', amount: -5, type: 'Debit' as const }
    ];
    const first = await StatementImportService.importRows(uid, rows);
    assert(first.insertedCount === 4, 'Import inserts valid rows, including two identical same-day purchases', `inserted ${first.insertedCount}`);
    assert(first.invalidRows === 2, 'Import counts rows with a bad date or non-positive amount as invalid', `invalid ${first.invalidRows}`);

    const again = await StatementImportService.importRows(uid, rows);
    assert(again.insertedCount === 0 && again.skippedDuplicates === 4, 'Uploading the same statement twice does not duplicate transactions', `inserted ${again.insertedCount}, skipped ${again.skippedDuplicates}`);

    const summary = await StatementImportService.getSummary(uid);
    assert(summary !== null && summary.transactionCount === 4, 'Summary counts the imported transactions');
    assert(summary !== null && Math.abs(summary.totalSpent - 2199.5) < 0.001, 'Summary totals debits only', `spent ${summary?.totalSpent}`);
    assert(summary !== null && summary.totalIncome === 50000, 'Summary totals credits as income');
    assert(summary !== null && summary.categories.some((c) => c.category === 'Food' && c.amount === 900), 'Summary groups Swiggy spending under Food');
    assert(summary !== null && summary.categories.some((c) => c.category === 'Shopping'), 'Summary groups Amazon spending under Shopping');
    assert(summary !== null && summary.startDate === '2025-04-03' && summary.endDate === '2025-05-01', 'Summary reports the statement date range');
    assert(summary !== null && summary.monthly.length === 1 && summary.monthly[0].month === '2025-04', 'Summary lists only months that have spending');

    // Bank statement and app statement of the same payments: stored once, with the app filled in
    const both = (await AuthService.signup({ name: 'Two Files', email: 'two.files@finance.in', password: 'mypassword123', phone: '9876543210' })).user.id;
    const bankRows = [
      { date: '2026-07-03', description: 'UPI/DR/618412345678/SWIGGY/YESB/swiggy@ybl/UPI', amount: 320, type: 'Debit' as const },
      { date: '2026-07-03', description: 'UPI/DR/618412345679/TEA STALL/PYTM/paytmqr28@paytm/UPI', amount: 20, type: 'Debit' as const },
      { date: '2026-07-04', description: 'POS 512967XXXXXX4021 CROMA', amount: 999, type: 'Debit' as const }
    ];
    const appRows = [
      { date: '2026-07-03', description: 'Paid to Swiggy', amount: 320, type: 'Debit' as const, ref: '618412345678' },
      { date: '2026-07-05', description: 'Paid to Ola Cabs', amount: 150, type: 'Debit' as const, ref: '618612345670' }
    ];
    await StatementImportService.importRows(both, bankRows);
    const merged = await StatementImportService.importRows(both, appRows, 'Google Pay');
    assert(merged.insertedCount === 1 && merged.appsMatched === 1, "A payment in both the bank's and the app's statement is stored once", JSON.stringify(merged));
    const mergedSummary = await StatementImportService.getSummary(both);
    assert(mergedSummary?.totalSpent === 1489, 'Nothing is counted twice', `${mergedSummary?.totalSpent}`);
    assert(mergedSummary?.sources[0].source === 'Google Pay' && mergedSummary.sources[0].amount === 470 && mergedSummary.sources[0].merchants[0].merchant === 'Swiggy',
      'The summary shows spending through each app and where it went', JSON.stringify(mergedSummary?.sources));
    assert(mergedSummary?.sources.reduce((n, s) => n + s.amount, 0) === mergedSummary?.totalSpent, 'Spending by app adds up to the total');
    const bankAgain = await StatementImportService.importRows(both, bankRows);
    assert(bankAgain.insertedCount === 0 && bankAgain.appsMatched === 0, 'Re-uploading the bank statement changes nothing');
    assert((await StatementImportService.getSummary(both))?.sources[0].amount === 470, 'Re-uploading the bank statement keeps the known app');

    // Rows saved by the older version carry a guessed app; uploading the file again corrects them
    await db.query("UPDATE transactions SET payment_source = 'PhonePe', external_transaction_id = 'stmt:old' WHERE user_id = $1 AND amount = 20", [both]);
    await StatementImportService.importRows(both, bankRows);
    const repaired = await db.queryOne<{ payment_source: string }>('SELECT payment_source FROM transactions WHERE user_id = $1 AND amount = 20', [both]);
    assert(repaired?.payment_source === 'Unknown/Other', 'A wrongly guessed app is corrected when the statement is uploaded again', repaired?.payment_source);

    // An uploaded statement is not a bank: a user can still connect one bank afterwards, but only one
    const bankAfterStatement = await AccountService.connectMockAccount(uid, 'HDFC Bank');
    assert(bankAfterStatement.consent_granted === 1, 'A user with only an uploaded statement can connect a bank');
    let secondRefused = false;
    try { await AccountService.connectMockAccount(uid, 'ICICI Bank'); } catch (e) { secondRefused = e instanceof BankAlreadyConnectedError; }
    assert(secondRefused, 'A second bank is refused even when a statement is also uploaded');

    const accts = (await AccountService.getAccounts(uid)).filter((a) => a.provider_id === 'statement');
    assert(accts.length === 1 && accts[0].provider_id === 'statement' && accts[0].consent_granted === 1, 'Import creates a single active statement account');
    let syncRejected = false;
    try { await AccountService.syncAccountData(uid, accts[0].id); } catch { syncRejected = true; }
    assert(syncRejected, 'A statement account cannot be synced like a bank connection');
  } catch (err) {
    assert(false, 'Statement import tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // MANUAL ENTRY + OPENING DATE
  // -------------------------------------------------------------
  console.log('\n--- Manual Entry ---');
  try {
    const mUser = await AuthService.signup({ name: 'Manual User', email: 'manual.user@finance.in', password: 'mypassword123', phone: '9876543211' });
    const mid = mUser.user.id;
    const TODAY = '2026-12-10';

    assert((await ManualEntryService.anchorDate(mid, TODAY)) === TODAY, 'A user with no transactions opens on today');

    const tx = await ManualEntryService.add(mid, { date: '2026-12-09', amount: 120.456, type: 'Debit', merchant: '  Local   Tea Shop ', note: 'chai' }, TODAY);
    assert(tx.amount === 120.46 && tx.type === 'Debit', 'Manual entry rounds the amount to paise and keeps the type', `amount ${tx.amount}`);
    assert(tx.merchant === 'Local Tea Shop' && tx.category === 'Food', 'Manual entry tidies the merchant and auto-categorises it', `${tx.merchant}/${tx.category}`);

    const picked = await ManualEntryService.add(mid, { date: TODAY, amount: 999, merchant: 'Gift', category: 'Shopping' }, TODAY);
    assert(picked.category === 'Shopping', 'A category chosen by the user is respected');

    const income = await ManualEntryService.add(mid, { date: TODAY, amount: 5000, type: 'Credit', merchant: 'Freelance client' }, TODAY);
    assert(income.type === 'Credit' && income.category === 'Other', 'Manual income is stored as a credit');

    assert((await ManualEntryService.anchorDate(mid, TODAY)) === TODAY, 'The opening date follows the latest transaction');
    assert((await ManualEntryService.anchorDate(mid, '2026-12-09')) === '2026-12-09', 'The opening date never goes past today');

    for (const [label, input] of [
      ['zero amount', { date: TODAY, amount: 0, merchant: 'X' }],
      ['negative amount', { date: TODAY, amount: -5, merchant: 'X' }],
      ['text amount', { date: TODAY, amount: '50', merchant: 'X' }],
      ['bad date', { date: '2026-13-40', amount: 5, merchant: 'X' }],
      ['future date', { date: '2026-12-11', amount: 5, merchant: 'X' }],
      ['missing merchant', { date: TODAY, amount: 5, merchant: '   ' }],
      ['bad type', { date: TODAY, amount: 5, merchant: 'X', type: 'Refund' }]
    ] as const) {
      let refused = false;
      try { await ManualEntryService.add(mid, input as any, TODAY); } catch (e) { refused = e instanceof ManualEntryError; }
      assert(refused, `Manual entry refuses ${label}`);
    }

    const mAccounts = (await AccountService.getAccounts(mid)).filter((a) => a.provider_id === 'manual');
    assert(mAccounts.length === 1, 'All manual entries share one hidden account', `${mAccounts.length} accounts`);
    const bankOk = await AccountService.connectMockAccount(mid, 'HDFC Bank');
    assert(bankOk.consent_granted === 1, 'A user with manual entries can still connect one bank');
    let manualSyncRejected = false;
    try { await AccountService.syncAccountData(mid, mAccounts[0].id); } catch { manualSyncRejected = true; }
    assert(manualSyncRejected, 'The manual account cannot be synced like a bank');
  } catch (err) {
    assert(false, 'Manual entry tests failed', (err as Error).message);
  }

  // -------------------------------------------------------------
  // LIVE PAYMENTS FROM UPI APP ALERTS
  // -------------------------------------------------------------
  console.log('\n--- Payment Alerts ---');
  try {
    let n = 20;
    const newUser = async () => (await AuthService.signup({ name: 'Alert User', email: `alert.user${++n}@finance.in`, password: 'mypassword123', phone: `98765432${n}` })).user.id;
    // Just now, so that a statement saved by these tests is always newer than the alerts; dates follow from it
    const now = Date.now();
    const day = todayInIndia(now - 60000);
    const alert = (merchant: string, amount: number, over: object = {}) => ({ app: 'Google Pay', amount, type: 'Debit', merchant, at: now - 60000, ...over });
    const bank = (description: string, amount: number, occurrence = 0, date = day) => ({ date, description, amount, type: 'Debit' as const, occurrence });
    const all = (id: number) => db.queryAll<any>('SELECT * FROM transactions WHERE user_id = $1 ORDER BY id', [id]);

    const a1 = await newUser();
    const first = await PaymentAlertsService.add(a1, [alert('SWIGGY', 320), alert('Sharma Canteen', 20)], now);
    let rows = await all(a1);
    assert(first.insertedCount === 2 && rows[0].payment_source === 'Google Pay' && rows[0].merchant === 'Swiggy' && rows[0].category === 'Food', 'An alert becomes a transaction with its app, shop and category', JSON.stringify(rows[0]));
    const again = await PaymentAlertsService.add(a1, [alert('SWIGGY', 320), alert('Sharma Canteen', 20)], now);
    assert(again.insertedCount === 0 && again.skippedDuplicates === 2, 'Sending the same alerts again adds nothing');

    const merged = await StatementImportService.importRows(a1, [
      bank('UPI/612345678901/BHARATPE90123/Pay', 20), bank('UPI-SWIGGY-swiggy@icici-612345678902-UPI', 320), bank('ATM CASH 1234', 500)
    ]);
    rows = await all(a1);
    assert(rows.length === 3 && merged.insertedCount === 1, 'A bank statement uploaded later does not count alert payments twice', `${rows.length} rows`);
    assert(rows.filter((r: any) => r.payment_source === 'Google Pay').length === 2, 'The app learned from the alert is kept');
    assert(rows.some((r: any) => r.merchant === 'Sharma Canteen' && r.external_transaction_id === 'upi:612345678901:D'), "The alert's shop name is kept and the bank's reference added");
    const reupload = await StatementImportService.importRows(a1, [bank('UPI/612345678901/BHARATPE90123/Pay', 20), bank('ATM CASH 1234', 500)]);
    assert(reupload.insertedCount === 0, 'Uploading that statement again adds nothing');
    const summary = await StatementImportService.getSummary(a1);
    assert(summary?.transactionCount === 3 && summary.totalSpent === 840, 'Matched payments appear in the statement summary', JSON.stringify([summary?.transactionCount, summary?.totalSpent]));
    assert((await PaymentAlertsService.add(a1, [alert('Sharma Canteen', 20)], now)).insertedCount === 0, 'An alert re-sent after the statement still adds nothing');

    const a2 = await newUser();
    await PaymentAlertsService.add(a2, [alert('Uber', 120), alert('Raju Tea', 20), alert('Raju Tea', 20, { at: now - 30000 })], now);
    const mixed = await StatementImportService.importRows(a2, [bank('UPI-ZOMATO-612345678911', 120), bank('UPI-UBER INDIA-612345678912', 120), bank('UPI-RAJU TEA-612345678913', 20), bank('UPI-RAJU TEA-612345678914', 20), bank('UPI-RAJU TEA-612345678915', 20)]);
    rows = await all(a2);
    assert(mixed.insertedCount === 2 && rows.length === 5, 'Equal amounts match one to one: 2 alerts and 3 teas in the bank make 3 teas', `${rows.length} rows`);
    assert(rows.find((r: any) => r.external_transaction_id === 'upi:612345678912:D')?.merchant === 'Uber', 'Two payments of one amount are matched by name');

    const a3 = await newUser();
    await StatementImportService.importRows(a3, [bank('UPI/612345678921/Sharma Canteen/x', 45)]);
    const late = await PaymentAlertsService.add(a3, [alert('Sharma Canteen', 45)], now);
    rows = await all(a3);
    assert(late.insertedCount === 0 && rows.length === 1 && rows[0].payment_source === 'Google Pay', 'An alert sent after the statement fills in the app instead of adding a payment');
    const second = await PaymentAlertsService.add(a3, [alert('Sharma Canteen', 45, { at: now + 120000 })], now + 180000);
    assert(second.insertedCount === 1, 'The same amount paid again after the statement was uploaded is a new payment');

    const a4 = await newUser();
    await PaymentAlertsService.add(a4, [alert('Ravi', 99, { ref: '612345678931' }), alert('Ravi', 99, { app: 'PhonePe' })], now);
    await StatementImportService.importRows(a4, [{ ...bank('Paid to Ravi', 99), ref: '612345678931' }], 'Google Pay');
    rows = await all(a4);
    assert(rows.length === 2 && rows.filter((r: any) => r.payment_source === 'PhonePe').length === 1, "One app's statement never takes over another app's payment", JSON.stringify(rows.map((r: any) => [r.payment_source, r.external_transaction_id])));

    const bad = await PaymentAlertsService.add(a4, [alert('X', -5), alert('X', 5, { app: 'BHIM' }), alert('X', 5, { at: now + 3600000 }), alert('X', 5, { at: 5 }), alert('X', 5, { type: 'Maybe' }), null as any], now);
    assert(bad.invalidRows === 6 && bad.insertedCount === 0, 'Impossible alerts are refused', JSON.stringify(bad));
    assert(todayInIndia(Date.parse('2026-12-14T20:00:00Z')) === '2026-12-15', 'A payment just after midnight in India gets the Indian date');
    assert((await AccountService.connectMockAccount(a4, 'HDFC Bank')).consent_granted === 1, 'Payment alerts do not count as the one connected bank');
  } catch (err) {
    assert(false, 'Payment alert tests failed', (err as Error).stack);
  }

  // -------------------------------------------------------------
  // CONTROLLING SPENDING DURING THE MONTH
  // -------------------------------------------------------------
  console.log('\n--- Month Pace & Insight Refresh ---');
  try {
    const pid = (await AuthService.signup({ name: 'Pace User', email: 'pace.user@finance.in', password: 'mypassword123', phone: '9876543212' })).user.id;
    const DAY = '2026-12-10';
    await db.query('DELETE FROM budgets WHERE user_id = $1', [pid]);
    await BudgetService.setBudget(pid, 'Food', 1000);
    const add = (date: string, amount: number, merchant = 'Swiggy') => ManualEntryService.add(pid, { date, amount, merchant }, DAY);
    await add('2026-11-05', 200); await add('2026-11-10', 100); await add('2026-11-11', 5000);
    await add('2026-12-01', 150); await add(DAY, 250);

    const now = (await BudgetService.getBudgets(pid, DAY, DAY)).pace;
    assert(now.is_current && now.days_left === 22, 'Days left include today (10 to 31 December)', `${now.days_left}`);
    assert(now.daily_allowance === 27, 'Daily allowance is what is left split over the days left, rounded down (600 / 22)', `${now.daily_allowance}`);
    assert(now.spent_to_day === 400 && now.last_month_spent_to_day === 300, 'Last month is compared up to the same day only', JSON.stringify(now));
    const past = (await BudgetService.getBudgets(pid, '2026-11-11', DAY)).pace;
    assert(!past.is_current && past.days_left === 0 && past.daily_allowance === 0, 'A finished month has no daily allowance');
    const lastDay = (await BudgetService.getBudgets(pid, DAY, '2026-12-31')).pace;
    assert(lastDay.days_left === 1 && lastDay.daily_allowance === 600, 'On the last day everything left can be spent');
    const march = (await BudgetService.getBudgets(pid, '2026-03-31', '2026-03-31')).pace;
    assert(march.month === '2026-03-01' && march.days_left === 1 && march.last_month_spent_to_day === 0, 'A 31st is compared with the end of a shorter month');
    const jan = (await BudgetService.getBudgets(pid, '2027-01-10', '2027-01-10')).pace;
    assert(jan.last_month_spent_to_day === 400, 'January is compared with December of the year before', `${jan.last_month_spent_to_day}`);

    await add(DAY, 700);
    const over = await BudgetService.getBudgets(pid, DAY, DAY);
    assert(over.total_spent === 1100 && over.pace.daily_allowance === 0, 'Past the plan there is no allowance left');

    await InsightsEngineService.refresh(pid, DAY);
    const alert = (await InsightsEngineService.getInsights(pid)).find((i) => i.insight_text.includes('exceeded your'));
    assert(!!alert && alert.insight_text.includes('100'), "Insights use the month of the user's own latest transaction", alert?.insight_text);
    await InsightsEngineService.dismissInsight(pid, alert!.id);
    await InsightsEngineService.refresh(pid, DAY);
    const still = (await InsightsEngineService.getInsights(pid)).filter((i) => i.insight_text === alert!.insight_text && !i.is_dismissed);
    assert(still.length === 0, 'A dismissed insight does not come back while its numbers are the same');
    assert((await BudgetService.startFromUsualSpending(pid)) === false, 'A plan the user set is never replaced');
    const uid = (await AuthService.signup({ name: 'Usual User', email: 'usual.user@finance.in', password: 'mypassword123', phone: '9876543213' })).user.id;
    const spend = (date: string, amount: number) => ({ date, description: `UPI/DR/${date.replace(/\D/g, '')}1234/SWIGGY`, amount, type: 'Debit' as const, occurrence: 0 });
    await StatementImportService.importRows(uid, [spend('2026-08-20', 9000), spend('2026-09-02', 1000), spend('2026-10-02', 2000), spend('2026-11-02', 1501), spend('2026-12-02', 90)]);
    assert(await BudgetService.startFromUsualSpending(uid), 'The example plans are replaced after a statement upload');
    const usual = (await BudgetService.getBudgets(uid, DAY, DAY)).categories;
    assert(usual.length === 1 && usual[0].category === 'Food' && usual[0].limit_amount === 1600, 'The plan is the average of the last three complete months, rounded up to ₹100', JSON.stringify(usual.map((b) => [b.category, b.limit_amount])));

    await add(DAY, 50); await InsightsEngineService.refresh(pid, DAY);
    assert((await InsightsEngineService.getInsights(pid)).some((i) => i.insight_text.includes('150') && !i.is_dismissed), 'It returns when the numbers change');
  } catch (err) {
    assert(false, 'Month pace tests failed', (err as Error).message);
  }

  console.log('\n========================================');
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('========================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite();
