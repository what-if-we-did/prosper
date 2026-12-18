import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router'
import { JournalPage } from '../features/journal/JournalPage'
import { JournalCalendar } from '../features/journal/JournalCalendar'
import { JournalSaved } from '../features/journal/JournalSaved'
import { ScanPage } from '../features/scan/ScanPage'
import { MealReviewPage } from '../features/scan/MealReviewPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { TodayPage } from '../features/today/TodayPage'
import { AppShell } from './AppShell'
import { SourcesPage } from '../features/settings/SourcesPage'
import { NutritionPage } from '../features/nutrition/NutritionPage'
import { NutritionMacros, NutritionMicros, NutritionSources, NutritionTrends } from '../features/nutrition/NutritionTabs'
import { NutrientDetail } from '../features/nutrition/NutrientDetail'
import { NutritionReport } from '../features/nutrition/NutritionReport'
import { FuelingPage } from '../features/fueling/FuelingPage'
import { SchedulePage } from '../features/fueling/SchedulePage'
import { ProfilePage } from '../features/settings/ProfileSettings'
import { RecognitionPage } from '../features/settings/RecognitionSettings'
import { DataPrivacyPage } from '../features/settings/DataPrivacy'
import { CompetitionPage, CompetitionsPage } from '../features/fueling/CompetitionPage'
import { InsightsPage } from '../features/coach/InsightsPage'
import { InsightsGoals, InsightsPatterns, InsightsPlan } from '../features/coach/InsightsTabs'
import { CoachSettings } from '../features/coach/CoachSettings'
import { SupplementSettings } from '../features/supplements/SupplementSettings'
import { SupplementScanPage } from '../features/supplements/SupplementScanPage'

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
          <Route path="/scan/review" element={<MealReviewPage />} />
          <Route path="/scan/supplement" element={<SupplementScanPage />} />
          <Route path="/journal" element={<JournalPage />} />
          <Route path="/journal/calendar" element={<JournalCalendar />} />
          <Route path="/journal/saved" element={<JournalSaved />} />
          <Route path="/nutrition" element={<NutritionPage />} />
          <Route path="/nutrition/macros" element={<NutritionMacros />} />
          <Route path="/nutrition/micros" element={<NutritionMicros />} />
          <Route path="/nutrition/trends" element={<NutritionTrends />} />
          <Route path="/nutrition/sources" element={<NutritionSources />} />
          <Route path="/nutrition/n/:key" element={<NutrientDetail />} />
          <Route path="/nutrition/report" element={<NutritionReport />} />
          <Route path="/activity" element={<FuelingPage />} />
          <Route path="/activity/schedule" element={<SchedulePage />} />
          <Route path="/activity/competition" element={<CompetitionsPage />} />
          <Route path="/activity/competition/:id" element={<CompetitionPage />} />
          {/* Overhaul 01: Fueling moved from Nutrition to the Activity tab. Old addresses (bookmarks, history) still work. */}
          <Route path="/nutrition/fueling" element={<Moved to="/activity" />} />
          <Route path="/nutrition/fueling/schedule" element={<Moved to="/activity/schedule" />} />
          <Route path="/nutrition/fueling/competition/:id" element={<MovedCompetition />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/profile" element={<ProfilePage />} />
          <Route path="/settings/recognition" element={<RecognitionPage />} />
          <Route path="/settings/data" element={<DataPrivacyPage />} />
          <Route path="/settings/sources" element={<SourcesPage />} />
          <Route path="/settings/guidance" element={<CoachSettings />} />
          <Route path="/settings/supplements" element={<SupplementSettings />} />
          <Route path="/nutrition/insights" element={<InsightsPage />} />
          <Route path="/nutrition/insights/patterns" element={<InsightsPatterns />} />
          <Route path="/nutrition/insights/goals" element={<InsightsGoals />} />
          <Route path="/nutrition/insights/plan" element={<InsightsPlan />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}

/** Redirect an old address to its new one, keeping the query (e.g. ?date=, ?edit=, ?new=1&day=). */
function Moved({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

function MovedCompetition() {
  const { id = '' } = useParams()
  return <Moved to={`/activity/competition/${encodeURIComponent(id)}`} />
}
