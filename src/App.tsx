import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { Home } from './pages/Home'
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
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
