import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { SignInPage } from './auth/SignInPage'
import { Layout } from './components/Layout'
import { SettingsPage } from './pages/SettingsPage'
import { Placeholder } from './pages/Placeholder'
import { AllRecipesPage } from './pages/AllRecipesPage'
import { RecipeEditorPage } from './pages/RecipeEditorPage'
import { RecipePage } from './pages/RecipePage'
import { CookbookPage } from './pages/CookbookPage'
import { CookbooksPage } from './pages/CookbooksPage'
import { NewCookbookPage } from './pages/NewCookbookPage'
import { CookbooksProvider } from './lib/CookbooksProvider'
import { Toaster } from './components/Toast'
import { JoinPage } from './pages/JoinPage'
import { SharedPage } from './pages/SharedPage'
import { ExplorePage } from './pages/ExplorePage'
import { SavedPage } from './pages/SavedPage'
import { PrivacyPage } from './pages/legal/PrivacyPage'
import { TermsPage } from './pages/legal/TermsPage'

function Routed() {
  const { session, loading } = useAuth()

  if (loading) return <div className="loading">Loading…</div>
  // Explore and public pages will move outside this gate when they're built.
  if (!session) return <SignInPage />

  return (
    <CookbooksProvider>
      <Toaster />
      <Routes>
      <Route element={<Layout />}>
        <Route index element={<AllRecipesPage />} />
        <Route path="cookbooks" element={<CookbooksPage />} />
        <Route path="cookbooks/new" element={<NewCookbookPage />} />
        <Route path="cookbooks/:id" element={<CookbookPage />} />
        <Route path="shared" element={<SharedPage />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="recipes/new" element={<RecipeEditorPage />} />
        <Route path="recipes/:id" element={<RecipePage />} />
        <Route path="recipes/:id/edit" element={<RecipeEditorPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Placeholder title="Not found" note="That page doesn't exist." />} />
      </Route>
      </Routes>
    </CookbooksProvider>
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
          <Route path="join/:code" element={<JoinPage />} />
          <Route path="*" element={<Routed />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
