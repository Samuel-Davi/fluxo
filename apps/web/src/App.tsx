import { Route, Routes } from 'react-router'

// Telas provisórias: o login e os gastos entram nas Tasks 4 e 5.
const Home = () => <h1>Fluxo</h1>
const Login = () => <h1>Entrar</h1>

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Home />} />
    </Routes>
  )
}
