import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Cpu, Wifi } from 'lucide-react'
import { AuthProvider } from './auth/AuthContext'
import { GuestOnly, RequireLogin } from './auth/guards'
import BinGeneratorPage from './pages/BinGeneratorPage'
import CellEntryPage from './pages/CellEntryPage'
import CellGroupsPage from './pages/CellGroupsPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import LoginPage from './pages/LoginPage'
import MinGeneratorPage from './pages/MinGeneratorPage'
import ModulesPage from './pages/ModulesPage'
import PacksPage from './pages/PacksPage'
import PlaceholderPage from './pages/PlaceholderPage'
import RegistrationPage from './pages/RegistrationPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import RouteConfigPage from './pages/RouteConfigPage'
import WirelessScannerPage from './pages/WirelessScannerPage'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<RequireLogin />}>
            <Route path="/" element={<CellEntryPage />} />
            <Route path="/cell-groups" element={<CellGroupsPage />} />
            <Route path="/modules" element={<ModulesPage />} />
            <Route path="/packs" element={<PacksPage />} />
            <Route path="/bms" element={<PlaceholderPage title="BMS" icon={<Cpu size={24} />} tone="green" message="Battery management system details will appear here." />} />
            <Route path="/iot" element={<PlaceholderPage title="IOT" icon={<Wifi size={24} />} tone="purple" message="Connected device data will appear here." />} />
            <Route path="/bin-generator" element={<BinGeneratorPage />} />
            <Route path="/min-generator" element={<MinGeneratorPage />} />
            <Route path="/config-line" element={<RouteConfigPage />} />
            <Route path="/wireless-scanner" element={<WirelessScannerPage />} />
          </Route>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/registration" element={<RegistrationPage />} />
          </Route>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
