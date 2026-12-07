import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { SignInPage } from './auth/SignInPage'
import { Layout } from './components/Layout'
import { PublicLayout } from './components/PublicLayout'
import { Toaster } from './components/Toast'
import { CookbooksProvider } from './lib/CookbooksProvider'
import { AdminPage } from './pages/AdminPage'
import { AllRecipesPage } from './pages/AllRecipesPage'
import { CookbookPage } from './pages/CookbookPage'
import { CookbooksPage } from './pages/CookbooksPage'
import { CookModePage } from './pages/CookModePage'
import { PrintCookbookPage } from './pages/PrintCookbookPage'
import { PrintRecipePage } from './pages/PrintRecipePage'
import { ExplorePage } from './pages/ExplorePage'
import { GroceriesPage } from './pages/GroceriesPage'
import { ImportPage } from './pages/ImportPage'
import { JoinPage } from './pages/JoinPage'
import { MealPlanPage } from './pages/MealPlanPage'
import { NewCookbookPage } from './pages/NewCookbookPage'
import { Placeholder } from './pages/Placeholder'
import { ProfilePage } from './pages/ProfilePage'
import { RecipeEditorPage } from './pages/RecipeEditorPage'
import { RecipeHistoryPage } from './pages/RecipeHistoryPage'
import { RecipePage } from './pages/RecipePage'
import { SavedPage } from './pages/SavedPage'
import { SettingsPage } from './pages/SettingsPage'
import { SharedPage } from './pages/SharedPage'
import { PrivacyPage } from './pages/legal/PrivacyPage'
import { TermsPage } from './pages/legal/TermsPage'

// /signin?next=/recipes/123 — after signing in, go back where they were.
function SignInRoute() {
  const { session } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next')
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
  return session ? <Navigate to={safeNext} replace /> : <SignInPage />
}

function AppRoutes() {
  const { session, loading } = useAuth()
  if (loading) return <div className="loading">Loading…</div>
  const signedIn = !!session

  return (
    <CookbooksProvider>
      <Toaster />
      <Routes>
        {/* Always reachable (Google requires privacy and terms to be public). */}
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="join/:code" element={<JoinPage />} />
        <Route path="signin" element={<SignInRoute />} />
        <Route path="recipes/:id/cook" element={<CookModePage />} />
        <Route path="recipes/:id/print" element={<PrintRecipePage />} />
        <Route path="cookbooks/:id/print" element={<PrintCookbookPage />} />

        {/* Anyone can open these; what they see is decided by the database rules. */}
        <Route element={signedIn ? <Layout /> : <PublicLayout />}>
          <Route path="explore" element={<ExplorePage />} />
          <Route path="recipes/:id" element={<RecipePage />} />
          <Route path="cookbooks/:id" element={<CookbookPage />} />
          <Route path="people/:id" element={<ProfilePage />} />
        </Route>

        {signedIn ? (
          <Route element={<Layout />}>
            <Route index element={<AllRecipesPage />} />
            <Route path="cookbooks" element={<CookbooksPage />} />
            <Route path="cookbooks/new" element={<NewCookbookPage />} />
            <Route path="shared" element={<SharedPage />} />
            <Route path="saved" element={<SavedPage />} />
            <Route path="plan" element={<MealPlanPage />} />
            <Route path="groceries" element={<GroceriesPage />} />
            <Route path="recipes/new" element={<RecipeEditorPage />} />
            <Route path="recipes/import" element={<ImportPage />} />
            <Route path="recipes/:id/edit" element={<RecipeEditorPage />} />
            <Route path="recipes/:id/history" element={<RecipeHistoryPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="admin" element={<AdminPage />} />
            <Route path="*" element={<Placeholder title="Not found" note="That page doesn't exist." />} />
          </Route>
        ) : (
          <>
            {/* Keep "new" from being read as an id by the public routes above. */}
            <Route path="recipes/new" element={<SignInPage />} />
            <Route path="recipes/import" element={<SignInPage />} />
            <Route path="cookbooks/new" element={<SignInPage />} />
            <Route path="*" element={<SignInPage />} />
          </>
        )}
      </Routes>
    </CookbooksProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
