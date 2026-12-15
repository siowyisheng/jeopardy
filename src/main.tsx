import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthorPage } from './game/AuthorPage';
import { HostPage } from './game/HostPage';
import { PlayPage } from './game/PlayPage';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PlayPage />} />
        <Route path="/host" element={<HostPage />} />
        <Route path="/author" element={<AuthorPage />} />
        <Route path="*" element={<PlayPage />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
