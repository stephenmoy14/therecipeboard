import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { SignInPage } from './auth/SignInPage'
import { Layout } from './components/Layout'
import { SettingsPage } from './pages/SettingsPage'
import { Placeholder } from './pages/Placeholder'
import { AllRecipesPage } from './pages/AllRecipesPage'
import { RecipeEditorPage } from './pages/RecipeEditorPage'
import { RecipePage } from './pages/RecipePage'
import { PrivacyPage } from './pages/legal/PrivacyPage'
import { TermsPage } from './pages/legal/TermsPage'

function Routed() {
  const { session, loading } = useAuth()

  if (loading) return <div className="loading">Loading…</div>
  // Explore and public pages will move outside this gate when they're built.
  if (!session) return <SignInPage />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<AllRecipesPage />} />
        <Route path="cookbooks" element={<Placeholder title="My Cookbooks" note="Coming in step 5." />} />
        <Route path="cookbooks/new" element={<Placeholder title="New cookbook" note="Coming in step 5." />} />
        <Route path="shared" element={<Placeholder title="Shared With Me" note="Coming in step 6." />} />
        <Route path="saved" element={<Placeholder title="Saved" note="Coming in step 8." />} />
        <Route path="explore" element={<Placeholder title="Explore" note="Coming in step 8." />} />
        <Route path="recipes/new" element={<RecipeEditorPage />} />
        <Route path="recipes/:id" element={<RecipePage />} />
        <Route path="recipes/:id/edit" element={<RecipeEditorPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Placeholder title="Not found" note="That page doesn't exist." />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public pages: no sign-in needed (Google requires these to be reachable). */}
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="*" element={<Routed />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
