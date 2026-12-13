import React, { useState } from 'react';
import SimulatorPage from './pages/SimulatorPage.jsx';
import ComparePage from './pages/ComparePage.jsx';
import BenchmarkPage from './pages/BenchmarkPage.jsx';

const TABS = [
  { id: 'simulator', label: 'Simulator' },
  { id: 'compare', label: 'Compare' },
  { id: 'benchmark', label: 'Benchmark' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('simulator');

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>CacheLab</h1>
          <span>E-Commerce Product-Catalog Cache Workbench</span>
        </div>

        <nav className="nav-tabs" aria-label="CacheLab views">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`nav-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="main-content">
        {activeTab === 'simulator' && <SimulatorPage />}
        {activeTab === 'compare' && <ComparePage />}
        {activeTab === 'benchmark' && <BenchmarkPage />}
      </main>
    </div>
  );
}
