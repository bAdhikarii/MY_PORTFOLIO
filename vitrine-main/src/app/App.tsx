import { ThemeProvider } from '@app/ThemeContext';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { GalleryPage } from '@/pages/GalleryPage';
import { SceneRoutePage } from '@/pages/SceneRoutePage';
import { SkillsPage } from '@/pages/SkillsPage';

const routerBasename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export function App() {
  return (
    <ThemeProvider>
      <BrowserRouter basename={routerBasename}>
        <Routes>
          <Route path="/" element={<GalleryPage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/scenes/:sceneId" element={<SceneRoutePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
