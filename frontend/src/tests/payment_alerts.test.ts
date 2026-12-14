import test from 'node:test';
import assert from 'node:assert/strict';
import { readAlert } from '../services/alertText.js';

// Only the two "has sent … to your bank account" texts are known real layouts. The others follow wording other
// trackers report, and must be replaced by real ones once seen on a phone.
const paid: Array<[string, string, number, string]> = [
  ['₹45.00 paid to Sharma Canteen', 'Tap to view details', 45, 'Sharma Canteen'],
  ['Payment successful', 'Paid ₹1,250 to Swiggy via UPI', 1250, 'Swiggy'],
  ['Payment of ₹120 to Zomato successful', '', 120, 'Zomato'],
  ['Payment successful', '₹60 to RAVI KUMAR', 60, 'RAVI KUMAR'],
  ['Paid ₹30 to Raju Tea Stall', 'from Paytm UPI Lite', 30, 'Raju Tea Stall'],
  ['PhonePe', 'You paid Rs. 99.50 to Dr. Rao Clinic using PhonePe', 99.5, 'Dr. Rao Clinic'],
  ['Money sent', 'Rs 500 sent successfully to Anita D', 500, 'Anita D'],
  ['Paid to BSES Rajdhani', '₹640', 640, 'BSES Rajdhani'],
  ['Paid ₹50 to Ravi', 'You won a scratch card!', 50, 'Ravi'],
  ['₹75 paid to Reward Store', '', 75, 'Reward Store'],
  ['Paid ₹80 to Due Coffee', 'Payment successful', 80, 'Due Coffee'],
  ['Google Pay', '₹500 debited from HDFC Bank 1234 for Netflix', 500, 'Netflix'],
];
const received: Array<[string, string, number, string]> = [
  ['Money received', 'Rahul Kumar Verma has sent ₹1 to your bank account State Bank of India-7310', 1, 'Rahul Kumar Verma'],
  ['Money received', 'Priya Sharma has sent ₹250 to your bank account HDFC Bank-5521', 250, 'Priya Sharma'],
  ['Rohan Kumar sent you ₹500', 'Tap to view details', 500, 'Rohan Kumar'],
  ['Aniket Patil paid you ₹1', '', 1, 'Aniket Patil'],
  ['Received ₹500 from Rohan Kumar', 'Money has been credited to your bank account', 500, 'Rohan Kumar'],
  ['₹200 received from Priya S', 'in your Bank Account', 200, 'Priya S'],
];

test('Payment alerts: money out', () => {
  for (const [title, text, amount, merchant] of paid) assert.deepEqual(readAlert(title, text), { type: 'Debit', amount, merchant }, `${title} / ${text}`);
});

test('Payment alerts: money in', () => {
  for (const [title, text, amount, merchant] of received) assert.deepEqual(readAlert(title, text), { type: 'Credit', amount, merchant }, `${title} / ${text}`);
});

test('Payment alerts: failed, asked-for, upcoming and advertising amounts are never counted', () => {
  for (const [title, text] of [
    ['You won ₹25 cashback!', 'Scratch your card to claim it'],
    ['Cashback of ₹50 received from Google Pay Rewards', ''],
    ['Payment of ₹45 to Ravi is pending', ''],
    ['Payment of ₹45 to Ravi failed', ''],
    ['Your payment was declined', '₹45 to Ravi'],
    ['Paid ₹45 to Ravi', 'Pending with your bank'],
    ['Rohan has requested ₹200', 'Pay now on PhonePe'],
    ['Payment of ₹45 to Sharma Canteen failed', 'Any money debited will be refunded'],
    ['Your electricity bill of ₹640 is due on 10 Nov', ''],
    ['Payment pending', 'Your payment of ₹50 to Ravi is being processed. Pending with bank'],
    ['Upcoming payment', '₹999 will be debited for Netflix on 25 Oct'],
    ['Get up to ₹500', 'on your first gold purchase'],
  ]) assert.equal(readAlert(title, text), 'ignore', title);
});

test('Payment alerts: unclear wording is left for the user instead of guessed', () => {
  for (const [title, text] of [
    ['Complete your payment of ₹120 to Zomato', ''],
    ['₹300', 'Split with friends'],
    ['₹50 credited', 'to your account'],
    ['Refund', '₹120 refunded to your account'],
    ['Payment of ₹80', 'Tap to view'],
  ]) assert.equal(readAlert(title, text), null, title);
});

test('Payment alerts: the UPI reference is kept only when there is exactly one', () => {
  assert.equal((readAlert('Paid ₹20 to Ravi', 'UPI Ref No: 612345678901') as { ref?: string }).ref, '612345678901');
  assert.equal((readAlert('Paid ₹20 to Ravi', 'UPI 612345678901 / 612345678902') as { ref?: string }).ref, undefined);
  assert.equal((readAlert('Paid ₹20 to Ravi', 'Wallet 612345678901234') as { ref?: string }).ref, undefined);
});
