'use client';
import dynamic from 'next/dynamic';
const App = dynamic(() => import('./App'), { ssr: false, loading: () => <div style={{ minHeight: '100dvh', background: '#0a2e24' }} /> });
export default function Spa() { return <App />; }
