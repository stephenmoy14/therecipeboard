import { Link } from 'react-router-dom'
import { CONTACT_EMAIL } from '../../lib/site'
import { LegalLayout } from './LegalLayout'

export function TermsPage() {
  return (
    <LegalLayout title="Terms of Service">
      <p>
        The Recipe Board is a free personal project for saving and sharing recipes. By using it, you
        agree to these terms.
      </p>

      <h2>Your content</h2>
      <p>
        You own the recipes, photos and comments you add. You give The Recipe Board permission to
        store and display them to the people you choose, and to everyone if you make them public.
        Only add content you have the right to share.
      </p>

      <h2>Be decent</h2>
      <p>
        Don't post anything illegal, hateful, harassing or spammy, and don't try to access other
        people's private recipes or break the service. We may remove content or accounts that do.
        Don't post other people's photos or writing as your own; recipes imported from websites keep their photos
        private for that reason. New accounts can share publicly after their first day. If you see something that
        breaks these rules, use Report.
      </p>

      <h2>No guarantees</h2>
      <p>
        The app is provided as is, without warranties. It may change, have downtime, or be shut down.
        Keep your own copy of recipes that matter to you. Recipes come from users, so check
        ingredients and allergens yourself.
      </p>

      <h2>Ending your account</h2>
      <p>
        You can stop using the app at any time and ask us to delete your account at{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See the{' '}
        <Link to="/privacy">Privacy Policy</Link> for what happens to your data.
      </p>

      <h2>Changes</h2>
      <p>If these terms change, we'll update the date at the top of this page.</p>
    </LegalLayout>
  )
}
