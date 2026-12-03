import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { SignInPage } from './auth/SignInPage'
import { Layout } from './components/Layout'
import { SettingsPage } from './pages/SettingsPage'
import { Placeholder } from './pages/Placeholder'

function Routed() {
  const { session, loading } = useAuth()

  if (loading) return <div className="loading">Loading…</div>
  // Explore and public pages will move outside this gate when they're built.
  if (!session) return <SignInPage />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Placeholder title="All Recipes" note="Your recipes and everything shared with you will show here." />} />
        <Route path="cookbooks" element={<Placeholder title="My Cookbooks" note="Coming in step 5." />} />
        <Route path="cookbooks/new" element={<Placeholder title="New cookbook" note="Coming in step 5." />} />
        <Route path="shared" element={<Placeholder title="Shared With Me" note="Coming in step 6." />} />
        <Route path="saved" element={<Placeholder title="Saved" note="Coming in step 8." />} />
        <Route path="explore" element={<Placeholder title="Explore" note="Coming in step 8." />} />
        <Route path="recipes/new" element={<Placeholder title="New recipe" note="Coming in step 3." />} />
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
        <Routed />
      </AuthProvider>
    </BrowserRouter>
  )
}
