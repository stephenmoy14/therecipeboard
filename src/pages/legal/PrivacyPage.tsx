import { Link } from 'react-router-dom'
import { CONTACT_EMAIL } from '../../lib/site'
import { LegalLayout } from './LegalLayout'

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy">
      <p>
        The Recipe Board is a small personal project for saving and sharing family recipes. This page
        explains what it stores about you and who can see it. The short version: it keeps what you
        need to use the app, it never sells your data, and it shows no ads.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account.</strong> When you sign in with Google, we receive your name, email
          address and profile photo. When you sign in with an email link, we receive your email
          address. We don't get your Google password or access to anything else in your Google account.
        </li>
        <li>
          <strong>What you add.</strong> Recipes, photos, cookbooks, comments, likes, saves, and your
          profile name and bio.
        </li>
        <li>
          <strong>Basic technical data.</strong> Our hosting providers keep standard server logs, such
          as IP address and browser type, for security and troubleshooting.
        </li>
      </ul>

      <h2>How we use it</h2>
      <p>
        Only to run the app: to sign you in, show your recipes and cookbooks, share them with the
        people you choose, and keep the service secure. We don't sell your data, use it for
        advertising, or share it with anyone except the service providers below.
      </p>

      <h2>Who can see your content</h2>
      <ul>
        <li>Recipes and cookbooks are private by default. Only you can see them.</li>
        <li>Members of a cookbook can see the recipes in it and the comments written there.</li>
        <li>Anything you make public, and comments in public cookbooks, can be seen by anyone.</li>
        <li>
          Your name and photo are shown to people you share a cookbook with. If your profile is
          public, anyone can see your name, bio and public recipes; otherwise others see "A home cook".
        </li>
        <li>
          Once something is public, others may copy it, for example by making a copy of a recipe or taking a
          screenshot. Making it private again stops new access but can't undo copies.
        </li>
      </ul>

      <h2>Service providers</h2>
      <ul>
        <li><strong>Supabase</strong> stores the database, photos and sign-in accounts.</li>
        <li><strong>Vercel</strong> hosts the website.</li>
        <li><strong>Google</strong> provides "Sign in with Google" and, if you use them, Google Drive import and recipe-card reading (Gemini).</li>
      </ul>
      <p>They process data on our behalf under their own privacy and security terms.</p>

      <h2>Google Drive and recipe-card scanning</h2>
      <p>
        If you choose "Open a Google Doc", you pick one document in Google's own file picker. The app reads only that
        document's text, once, to fill in a recipe. It can't see anything else in your Drive and doesn't keep access to it.
        The app's use of information received from Google APIs adheres to the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>, including the Limited Use requirements.
      </p>
      <p>
        If you scan a recipe card, the photo is sent to Google's Gemini service to read the text. Under Google's free
        tier, Google may use what's sent to improve its products, so only scan cards you're comfortable sharing that way.
      </p>

      <h2>Cookies and storage</h2>
      <p>
        We use your browser's local storage to keep you signed in. Google's sign-in button may set
        its own cookies. We don't use analytics or advertising cookies.
      </p>

      <h2>Keeping and deleting your data</h2>
      <p>
        Your data is kept while your account is active. You can edit or delete your recipes, photos
        and comments at any time. To delete your account, email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. We remove your name, photo and bio,
        and delete your private content. Recipes you placed in shared family cookbooks can stay
        there, shown as by a "Former member", so your family doesn't lose them; tell us if you want
        those removed too.
      </p>

      <h2>Children</h2>
      <p>The Recipe Board isn't directed at children under 13, and we don't knowingly collect their data.</p>

      <h2>Changes</h2>
      <p>If this policy changes, we'll update the date at the top of this page.</p>

      <h2>Contact</h2>
      <p>
        Questions or requests: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See also our{' '}
        <Link to="/terms">Terms of Service</Link>.
      </p>
    </LegalLayout>
  )
}
