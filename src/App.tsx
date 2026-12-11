import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { GroupPage } from './pages/GroupPage'
import { Home } from './pages/Home'
import { Join } from './pages/Join'
import { Welcome } from './pages/Welcome'

export default function App() {
  const { session, loading } = useAuth()

  if (loading) {
    return <div className="grid min-h-screen place-items-center text-4xl">🔥</div>
  }
  if (!session) return <Welcome />

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/g/:id" element={<GroupPage />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
