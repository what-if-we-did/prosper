import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { JournalPage } from '../features/journal/JournalPage'
import { ScanPage } from '../features/scan/ScanPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { TodayPage } from '../features/today/TodayPage'
import { AppShell } from './AppShell'
import { SourcesPage } from '../features/settings/SourcesPage'
import { NutritionPage } from '../features/nutrition/NutritionPage'
import { NutrientDetail } from '../features/nutrition/NutrientDetail'
import { NutritionReport } from '../features/nutrition/NutritionReport'
import { FuelingPage } from '../features/fueling/FuelingPage'
import { SchedulePage } from '../features/fueling/SchedulePage'
import { CompetitionPage } from '../features/fueling/CompetitionPage'
import { InsightsPage } from '../features/coach/InsightsPage'
import { CoachSettings } from '../features/coach/CoachSettings'

/**
 * Hash routing works unchanged on GitHub Pages (no server rewrites),
 * inside an installed PWA and inside a Capacitor WebView.
 */
export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/today" element={<TodayPage />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/nutrition" element={<NutritionPage />} />
          <Route path="/nutrition/n/:key" element={<NutrientDetail />} />
          <Route path="/nutrition/report" element={<NutritionReport />} />
          <Route path="/nutrition/fueling" element={<FuelingPage />} />
          <Route path="/nutrition/fueling/schedule" element={<SchedulePage />} />
          <Route path="/nutrition/fueling/competition/:id" element={<CompetitionPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/sources" element={<SourcesPage />} />
          <Route path="/settings/guidance" element={<CoachSettings />} />
          <Route path="/nutrition/insights" element={<InsightsPage />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
