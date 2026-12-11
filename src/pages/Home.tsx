import { Layout } from '../components/Layout'
import { useAuth } from '../lib/auth'

export function Home() {
  const { profile } = useAuth()
  return (
    <Layout>
      <h2 className="font-display text-3xl font-extrabold">Hola, {profile?.display_name ?? '👋'}</h2>
      <p className="text-ink/60">Tus grupos aparecerán aquí.</p>
    </Layout>
  )
}
