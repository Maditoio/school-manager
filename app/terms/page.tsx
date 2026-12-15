import type { Metadata } from 'next'
import { LegalPage } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
  title: 'Terms of Service | Azelio',
  description: 'Terms governing use of the Azelio school management platform and mobile applications.',
}

export default function TermsOfServicePage() {
  return (
    <LegalPage title="Terms of Service" updated="15 December 2026">
      <p>
        These Terms of Service (&quot;Terms&quot;) govern access to and use of Azelio&apos;s school management platform,
        websites, and mobile applications (the &quot;Services&quot;), operated at{' '}
        <a href="https://www.azelio.app">www.azelio.app</a>. By accessing or using the Services, you agree to these
        Terms.
      </p>
      <p>
        If you use the Services on behalf of a school or organisation, you represent that you have authority to bind
        that organisation, and &quot;you&quot; includes that organisation.
      </p>

      <h2>1. The Services</h2>
      <p>
        Azelio provides software tools for school administration, teaching, parent/student portals, communications,
        fees, and related operations. Features available to you depend on your role, school configuration, and
        subscription plan.
      </p>

      <h2>2. Accounts and access</h2>
      <ul>
        <li>You must provide accurate account information and keep credentials confidential.</li>
        <li>School administrators are responsible for inviting users, assigning roles, and managing school data.</li>
        <li>You must promptly notify us of unauthorised access to your account.</li>
        <li>We may suspend accounts that compromise security or violate these Terms.</li>
      </ul>

      <h2>3. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use the Services unlawfully or to harm students, staff, parents, or others</li>
        <li>Upload malware, attempt unauthorised access, or disrupt the Services</li>
        <li>Scrape, reverse engineer, or misuse the Services except as allowed by law</li>
        <li>Share accounts in a way that bypasses role-based access controls</li>
        <li>Use the Services to send spam or abusive communications</li>
      </ul>

      <h2>4. School data and content</h2>
      <p>
        Schools retain ownership of their student, staff, academic, and operational data submitted to the Services
        (&quot;School Data&quot;). You grant Azelio a licence to host, process, and display School Data solely to
        provide and improve the Services and as described in our{' '}
        <a href="/privacy">Privacy Policy</a>.
      </p>
      <p>
        Schools are responsible for the accuracy of School Data, obtaining any required consents (including for minors
        where applicable), and complying with education and privacy laws in their jurisdiction.
      </p>

      <h2>5. Subscriptions, fees, and payments</h2>
      <ul>
        <li>Paid plans are billed according to the pricing and terms agreed with the school.</li>
        <li>Late or failed payment may result in limited access or suspension.</li>
        <li>
          In-app or portal fee payments between parents/students and a school are transactions with that school; Azelio
          may facilitate recording or payment processing through third-party providers.
        </li>
      </ul>

      <h2>6. Mobile application</h2>
      <p>
        The Azelio School app is licensed, not sold, for use with an authorised school account. App store rules
        (including Google Play) also apply. If those rules conflict with these Terms for app distribution, the store
        rules control for that distribution relationship.
      </p>

      <h2>7. Intellectual property</h2>
      <p>
        Azelio and its licensors own the Services, software, branding, and documentation. These Terms do not transfer
        ownership of our intellectual property to you. Feedback you provide may be used to improve the Services without
        obligation to you.
      </p>

      <h2>8. Third-party services</h2>
      <p>
        The Services may integrate with third parties (for example payment processors or messaging providers). Their
        terms and privacy policies govern your use of those services.
      </p>

      <h2>9. Disclaimers</h2>
      <p>
        The Services are provided &quot;as is&quot; and &quot;as available&quot; to the maximum extent permitted by law.
        We do not warrant uninterrupted or error-free operation. Schools remain responsible for educational decisions,
        safeguarding, and statutory compliance.
      </p>

      <h2>10. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, Azelio is not liable for indirect, incidental, special, consequential,
        or punitive damages, or for loss of data, profits, or business opportunities. Our total liability arising from
        the Services is limited to the fees paid by the applicable school to Azelio for the Services in the twelve (12)
        months before the claim.
      </p>

      <h2>11. Termination</h2>
      <p>
        You may stop using the Services at any time. We may suspend or terminate access for breach of these Terms,
        non-payment, or risk to the platform. Upon termination, your right to use the Services ends. Provisions that by
        nature should survive (including ownership, disclaimers, and liability limits) will survive.
      </p>

      <h2>12. Changes</h2>
      <p>
        We may update these Terms by posting a revised version on this page. Material changes may also be communicated
        to school administrators. Continued use after the effective date constitutes acceptance where permitted by law.
      </p>

      <h2>13. Governing law</h2>
      <p>
        These Terms are governed by the laws applicable to Azelio&apos;s principal place of business, without regard to
        conflict-of-law rules, unless mandatory local consumer or education law provides otherwise.
      </p>

      <h2>14. Contact</h2>
      <p>
        Questions about these Terms: <a href="mailto:hello@azelio.app">hello@azelio.app</a>
        <br />
        Privacy questions: <a href="mailto:privacy@azelio.app">privacy@azelio.app</a>
        <br />
        Website: <a href="https://www.azelio.app">https://www.azelio.app</a>
      </p>
    </LegalPage>
  )
}
