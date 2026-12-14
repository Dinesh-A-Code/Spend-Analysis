import React from 'react';

/*
 * Privacy Policy and Terms of Service.
 *
 * DRAFT: written to match what the app does today (checked against the code
 * on 15 December 2026). It is not legal advice; because the app handles
 * financial data, have a lawyer review it before public launch, and update it
 * before enabling live Account Aggregator connections.
 *
 * Fill in every [TO FILL] value below.
 */
export const LEGAL_LAST_UPDATED = '15 December 2026';

const PUBLISHER = {
  name: '[TO FILL: your full name or registered company name]',
  address: '[TO FILL: postal address]',
  email: '[TO FILL: contact email]',
  grievanceOfficer: '[TO FILL: Grievance Officer name]',
  grievanceEmail: '[TO FILL: grievance email]',
  hostingRegions: '[TO FILL: Vercel and Supabase regions, e.g. Singapore]',
  courtsCity: '[TO FILL: city]',
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-3">
    <h2 className="font-headline-md text-headline-md font-semibold text-text-primary">{title}</h2>
    {children}
  </section>
);

const P: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="font-body-sm text-body-sm text-on-surface-variant leading-relaxed">{children}</p>
);

const List: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ul className="list-disc pl-5 space-y-2 font-body-sm text-body-sm text-on-surface-variant leading-relaxed">
    {items.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);

const B: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <strong className="text-text-primary font-semibold">{children}</strong>
);

export const PrivacyPolicyContent: React.FC = () => (
  <div className="space-y-8">
    <Section title="1. Who we are">
      <P>
        Traceit Money is provided by {PUBLISHER.name}, {PUBLISHER.address} ("we", "us"). This policy
        explains what information the Traceit Money app collects, why, and the choices you have. It is
        written for users in India and follows the Digital Personal Data Protection Act, 2023.
      </P>
    </Section>

    <Section title="2. Demo status">
      <P>
        Traceit Money's bank connection is currently a <B>demo (sandbox)</B>: it does not access real bank
        accounts, and the transactions it adds are sample data. Statements you upload and live payments you
        turn on are your own real data. Before we enable real
        bank connections through an Account Aggregator, we will update this policy and ask for your
        consent again.
      </P>
    </Section>

    <Section title="3. Information we collect">
      <List
        items={[
          <>
            <B>Account details:</B> your name and email address, and your password, which we store only as
            a secure one-way hash, never as readable text.
          </>,
          <>
            <B>Profile details you choose to add:</B> mobile number, monthly income and savings target. The spending
            preferences you pick during setup are not sent to us or saved.
          </>,
          <>
            <B>Connected account details:</B> the bank's name, a masked account number (for example
            XXXX-XXXX-9876), the account type, and your consent reference and expiry date.
          </>,
          <>
            <B>Transactions shared under your consent:</B> date, description, amount, debit or credit,
            merchant, payment app (Google Pay, PhonePe, Paytm, or "Unknown/Other" when the data does not say)
            and spending category.
          </>,
          <>
            <B>Statements you upload:</B> the file is read on your device. We receive each transaction's date,
            description, amount and UPI reference, not the file or its password.
          </>,
          <>
            <B>Live payments, only if you turn them on (Android):</B> the app reads payment notifications from
            Google Pay, PhonePe and Paytm on your device. We receive the app used, the amount, the payee or
            payer, the time and the UPI reference if shown. The notification's text stays on your device, and
            notifications from all other apps are ignored.
          </>,
          <>
            <B>Information we create for you:</B> the spending plans you set and the insights we calculate
            from your transactions.
          </>,
          <>
            <B>Sign-in data:</B> a sign-in token saved on your device. When you log out, we keep that token's
            ID (not your data) until it would have expired, so it cannot be used again.
          </>,
          <>
            <B>Technical logs:</B> our hosting provider records technical information such as IP addresses
            and error messages to keep the service running and secure.
          </>,
        ]}
      />
    </Section>

    <Section title="4. What we never ask for">
      <P>
        We <B>never</B> ask for or store your bank password, UPI PIN, card number, CVV or one-time passwords
        (OTPs). If anyone asks for these in the name of Traceit Money, do not share them.
      </P>
    </Section>

    <Section title="5. How we use your information">
      <List
        items={[
          'To show your spending analysis: totals, categories, merchants, payment apps and trends.',
          'To compare your spending with the spending plans you set.',
          'To generate insights. Every number in an insight is calculated from your own transactions; we do not show insights whose numbers we cannot verify.',
          'To keep your account secure, for example by limiting repeated failed logins.',
        ]}
      />
      <P>
        Your transactions are analysed on Traceit Money's servers. We do <B>not</B> sell or rent your
        personal data, and we do not use it for advertising.
      </P>
    </Section>

    <Section title="6. Your consent">
      <P>
        We process your information on the basis of your consent: when you create an account, and when you
        approve the consent screen before connecting an account. You can withdraw consent at any time (see
        section 10). Withdrawing does not affect processing that happened before.
      </P>
    </Section>

    <Section title="7. Who we share it with">
      <P>We share information only with service providers that run the app for us:</P>
      <List
        items={[
          <>
            <B>Vercel</B> hosts the Traceit Money server.
          </>,
          <>
            <B>Supabase</B> hosts our database.
          </>,
          <>
            <B>Google Fonts:</B> the app loads its fonts from Google, so Google receives your device's IP
            address when the app starts.
          </>,
        ]}
      />
      <P>
        When real bank connections are added, your account data will reach us through an Account Aggregator
        regulated by the Reserve Bank of India, only after you approve it there. We may also disclose
        information when the law requires it.
      </P>
    </Section>

    <Section title="8. Where your data is stored">
      <P>
        Your data is stored on servers operated by Vercel and Supabase in {PUBLISHER.hostingRegions}.
        Connections between the app, our server and our database are encrypted.
      </P>
    </Section>

    <Section title="9. How long we keep it">
      <List
        items={[
          'Account and profile details: for as long as your account exists.',
          'Connected accounts, transactions, spending plans and insights: until you delete them with "Delete financial data", or your account is deleted.',
          'Logged-out session IDs: until the session would have expired (at most 7 days).',
        ]}
      />
    </Section>

    <Section title="10. Your choices and rights">
      <List
        items={[
          <>
            <B>Revoke consent</B> (Settings → your connected account → Revoke consent): stops any future access to that account.
            Data already stored stays until you delete it.
          </>,
          <>
            <B>Turn off live payments</B> (Profile → Live payments → Turn off): the app stops reading
            notifications. You can also remove its notification access in Android settings.
          </>,
          <>
            <B>Delete financial data</B> (Settings → Danger Zone): permanently removes your connected
            accounts, transactions, spending plans and insights from Traceit Money. It does not delete
            anything held by your bank, UPI app or Account Aggregator.
          </>,
          <>
            <B>Correct your details:</B> tap your initial at the top of any screen, then Edit profile, to
            change your name, mobile number, email, income and savings target.
          </>,
          <>
            <B>Delete your account</B> or <B>get a summary of your data:</B> email us at {PUBLISHER.email}.
            In-app account deletion is not available yet.
          </>,
          <>
            <B>Nominate someone</B> to exercise these rights for you in case of death or incapacity, by
            emailing us.
          </>,
        ]}
      />
    </Section>

    <Section title="11. How we protect your data">
      <List
        items={[
          'Encrypted (HTTPS) connections, and a verified encrypted connection to our database.',
          'Passwords stored only as secure hashes.',
          'Database rules that block public access to your data.',
          'Limits on repeated failed logins, and sessions that end when you log out.',
        ]}
      />
      <P>No system is completely secure, but we work to protect your information and fix problems quickly.</P>
    </Section>

    <Section title="12. Age limit">
      <P>Traceit Money is for people aged 18 and over. We do not knowingly collect data from children.</P>
    </Section>

    <Section title="13. Changes to this policy">
      <P>
        If we change this policy, we will update the date below and tell you in the app. For significant
        changes, such as enabling real bank connections, we will ask for your consent again.
      </P>
    </Section>

    <Section title="14. Contact and grievances">
      <P>
        Questions or requests: {PUBLISHER.email}. Grievance Officer: {PUBLISHER.grievanceOfficer},{' '}
        {PUBLISHER.grievanceEmail}. If you are not satisfied with our response, you may complain to the
        Data Protection Board of India.
      </P>
    </Section>
  </div>
);

export const TermsContent: React.FC = () => (
  <div className="space-y-8">
    <Section title="1. Agreement">
      <P>
        These terms are an agreement between you and {PUBLISHER.name} ("we", "us") for using the Traceit
        Money app. By creating an account you agree to them and to our Privacy Policy.
      </P>
    </Section>

    <Section title="2. Who can use Traceit Money">
      <P>You must be at least 18 years old and able to enter into a binding contract under Indian law.</P>
    </Section>

    <Section title="3. What Traceit Money is, and is not">
      <List
        items={[
          'Traceit Money helps you understand your spending: totals, categories, payment apps, trends, spending plans and insights.',
          'It is currently a demo that uses sample (sandbox) data, not your real bank accounts.',
          'It is not a bank, payment service or Account Aggregator, and it cannot move money.',
          <>
            It does <B>not</B> give financial, investment, tax or legal advice. Insights are automated
            calculations and may be incomplete or wrong. Check important figures with your bank before
            relying on them.
          </>,
        ]}
      />
    </Section>

    <Section title="4. Your account">
      <List
        items={[
          'Give accurate information and keep your password private.',
          'You are responsible for activity in your account. Tell us promptly if you think someone else has used it.',
          'Never share your bank password, UPI PIN, card details or OTPs with anyone, including us. We will never ask for them.',
        ]}
      />
    </Section>

    <Section title="5. Connecting accounts and consent">
      <P>
        Only connect accounts that belong to you. You can revoke consent at any time in Settings, and you can
        delete the financial data stored in Traceit Money separately. Neither action changes anything at
        your bank, UPI app or Account Aggregator.
      </P>
    </Section>

    <Section title="6. Acceptable use">
      <P>You agree not to:</P>
      <List
        items={[
          "access other people's data or accounts;",
          'try to break, overload, scrape or bypass the security of the service;',
          'copy, resell or reverse-engineer the app except where the law allows it;',
          'use the service for anything unlawful.',
        ]}
      />
    </Section>

    <Section title="7. Availability and changes">
      <P>
        We provide the service "as is". It may be slow or unavailable at times (for example, the server can
        take up to a minute to wake after a quiet period), and we may change, add or remove features.
      </P>
    </Section>

    <Section title="8. Fees">
      <P>Traceit Money is currently free. We will tell you in advance before introducing any charges.</P>
    </Section>

    <Section title="9. Ownership">
      <P>
        The app, its design and its code belong to {PUBLISHER.name}. Your data remains yours; you give us
        permission to process it only to provide the service, as described in the Privacy Policy.
      </P>
    </Section>

    <Section title="10. Ending your use">
      <P>
        You can stop using Traceit Money at any time, delete your financial data in Settings, and ask us to
        delete your account. We may suspend accounts that break these terms or put other users at risk.
      </P>
    </Section>

    <Section title="11. Limitation of liability">
      <P>
        To the extent the law allows, we are not liable for indirect or consequential losses, or for
        decisions you make based on the app's analysis or insights. Nothing in these terms limits rights you
        have under Indian consumer protection law.
      </P>
    </Section>

    <Section title="12. Governing law">
      <P>
        These terms are governed by the laws of India. Disputes are subject to the courts of{' '}
        {PUBLISHER.courtsCity}.
      </P>
    </Section>

    <Section title="13. Changes to these terms">
      <P>
        We will update the date below and notify you in the app when these terms change. Continuing to use
        the app after a change means you accept the updated terms.
      </P>
    </Section>

    <Section title="14. Contact">
      <P>Questions about these terms: {PUBLISHER.email}.</P>
    </Section>
  </div>
);
