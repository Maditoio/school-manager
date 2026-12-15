import type { Metadata } from 'next'
import { LegalPage } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
  title: 'Privacy Policy | Azelio',
  description: 'How Azelio collects, uses, and protects personal data for schools, staff, parents, and students.',
}

export default function PrivacyPolicyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="15 December 2026">
      <p>
        Azelio (&quot;we&quot;, &quot;us&quot;, &quot;our&quot;) provides school management software and related mobile
        applications (the &quot;Services&quot;), including the website at{' '}
        <a href="https://www.azelio.app">www.azelio.app</a> and the Azelio School mobile app. This Privacy Policy
        explains what information we process, why we process it, and the choices available to you.
      </p>
      <p>
        Schools that use Azelio act as controllers of their student, parent, and staff records. We process that
        information on their behalf to operate the Services.
      </p>

      <h2>1. Information we collect</h2>
      <p>Depending on your role and how the school configures Azelio, we may process:</p>
      <ul>
        <li>
          <strong>Account information</strong> — name, email, phone number, username, role, school affiliation, and
          authentication credentials (passwords are stored hashed).
        </li>
        <li>
          <strong>School and academic data</strong> — classes, attendance, assessments, results, timetables,
          announcements, messages, library loans, assets/inventory records, and related school operations data.
        </li>
        <li>
          <strong>Finance data</strong> — fee schedules, invoices, payment records, and billing information entered by
          the school or paid through integrated payment providers.
        </li>
        <li>
          <strong>Device and usage data</strong> — app or browser type, approximate network information, crash/error
          logs, and basic product analytics needed to keep the Services secure and reliable.
        </li>
        <li>
          <strong>Support communications</strong> — messages you send us (for example demo requests to{' '}
          <a href="mailto:hello@azelio.app">hello@azelio.app</a>).
        </li>
      </ul>

      <h2>2. Children and student data</h2>
      <p>
        Azelio is used by schools and may include information about minors. Student accounts and related records are
        created and managed by the school. Parents or guardians should contact the school for access, correction, or
        deletion requests related to a child&apos;s school records. We do not knowingly market directly to children.
      </p>

      <h2>3. How we use information</h2>
      <ul>
        <li>Provide, maintain, and improve the Services</li>
        <li>Authenticate users and protect accounts</li>
        <li>Enable school workflows (attendance, fees, messaging, reports, and similar features)</li>
        <li>Process payments where payment features are enabled</li>
        <li>Respond to support requests and communicate service-related notices</li>
        <li>Detect, prevent, and investigate abuse, fraud, or security incidents</li>
        <li>Comply with legal obligations</li>
      </ul>

      <h2>4. Legal bases</h2>
      <p>
        Where applicable law requires a legal basis, we rely on performance of a contract with the school or user,
        legitimate interests in operating a secure school platform, consent where required, and legal obligations.
      </p>

      <h2>5. Sharing of information</h2>
      <p>We may share information with:</p>
      <ul>
        <li>
          <strong>The school organisation</strong> that administers your account and determines who can access school
          data
        </li>
        <li>
          <strong>Service providers</strong> that help us host, operate, or secure the Services (for example cloud
          hosting, email delivery, analytics, crash reporting, or payment processors such as Stripe or mobile-money
          partners configured by the school)
        </li>
        <li>
          <strong>Authorities</strong> when required by law or to protect rights, safety, or security
        </li>
      </ul>
      <p>We do not sell personal information.</p>

      <h2>6. Payments</h2>
      <p>
        Fee and subscription payments may be processed by third-party payment providers. Those providers process card
        or mobile-money details under their own privacy policies. Azelio typically stores payment status and references
        needed for school records, not full card numbers.
      </p>

      <h2>7. Data retention</h2>
      <p>
        We retain information for as long as needed to provide the Services to the school, comply with legal
        obligations, resolve disputes, and enforce agreements. When a school ends its subscription or requests deletion,
        we delete or anonymise school data according to our retention practices and applicable agreements, except where
        we must keep limited records.
      </p>

      <h2>8. Security</h2>
      <p>
        We use administrative, technical, and organisational measures designed to protect personal data, including
        encrypted transport (HTTPS), access controls, and hashed passwords. No method of transmission or storage is
        completely secure.
      </p>

      <h2>9. Your rights and choices</h2>
      <p>Depending on your location and role, you may have rights to access, correct, delete, or export personal data, or to object to certain processing.</p>
      <ul>
        <li>
          <strong>Students, parents, and school staff</strong> — start with your school administrator, who controls most
          education records in Azelio.
        </li>
        <li>
          <strong>School administrators / privacy contacts</strong> — contact us at{' '}
          <a href="mailto:privacy@azelio.app">privacy@azelio.app</a> or{' '}
          <a href="mailto:hello@azelio.app">hello@azelio.app</a>.
        </li>
      </ul>

      <h2>10. International transfers</h2>
      <p>
        The Services may be hosted or supported in countries other than where you or your school are located. Where
        required, we use appropriate safeguards for cross-border transfers.
      </p>

      <h2>11. Mobile application</h2>
      <p>
        The Azelio School mobile app connects to the same Services as the web application. It may store an authentication
        token securely on the device so you can stay signed in. You can revoke access by signing out or asking your
        school administrator to disable the account.
      </p>

      <h2>12. Changes</h2>
      <p>
        We may update this Privacy Policy from time to time. We will post the updated version on this page and revise
        the &quot;Last updated&quot; date. Continued use of the Services after changes become effective constitutes
        acceptance of the updated policy where permitted by law.
      </p>

      <h2>13. Contact</h2>
      <p>
        Questions about this Privacy Policy: <a href="mailto:privacy@azelio.app">privacy@azelio.app</a> or{' '}
        <a href="mailto:hello@azelio.app">hello@azelio.app</a>
        <br />
        Website: <a href="https://www.azelio.app">https://www.azelio.app</a>
      </p>
    </LegalPage>
  )
}
