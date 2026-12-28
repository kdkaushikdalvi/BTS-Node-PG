import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Cpu, Wifi } from 'lucide-react'
import BinGeneratorPage from './pages/BinGeneratorPage'
import CellEntryPage from './pages/CellEntryPage'
import CellGroupsPage from './pages/CellGroupsPage'
import MinGeneratorPage from './pages/MinGeneratorPage'
import ModulesPage from './pages/ModulesPage'
import PacksPage from './pages/PacksPage'
import PlaceholderPage from './pages/PlaceholderPage'
import RouteConfigPage from './pages/RouteConfigPage'
import WirelessScannerPage from './pages/WirelessScannerPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<CellEntryPage />} />
        <Route path="/cell-groups" element={<CellGroupsPage />} />
        <Route path="/modules" element={<ModulesPage />} />
        <Route path="/packs" element={<PacksPage />} />
        <Route path="/bms" element={<PlaceholderPage title="BMS" icon={<Cpu size={24} />} tone="green" message="Battery management system details will appear here." />} />
        <Route path="/iot" element={<PlaceholderPage title="IOT" icon={<Wifi size={24} />} tone="purple" message="Connected device data will appear here." />} />
        <Route path="/bin-generator" element={<BinGeneratorPage />} />
        <Route path="/min-generator" element={<MinGeneratorPage />} />
        <Route path="/config-line" element={<RouteConfigPage />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/registration" element={<Navigate to="/" replace />} />
        <Route path="/wireless-scanner" element={<WirelessScannerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
