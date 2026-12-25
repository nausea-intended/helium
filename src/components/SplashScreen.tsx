import React from 'react';
import { HeliumLogo } from './HeliumLogo';

interface SplashScreenProps {
  onDone: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onDone }) => {
  const [exiting, setExiting] = React.useState(false);

  React.useEffect(() => {
    const t1 = setTimeout(() => setExiting(true), 1050);
    const t2 = setTimeout(() => onDone(), 1320);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onDone]);

  return (
    <div
      role="status"
      aria-label="Loading Helium"
      onClick={() => {
        setExiting(true);
        setTimeout(onDone, 180);
      }}
      className={`fixed inset-0 z-[100] bg-[#1F1F1F] flex items-center justify-center transition-opacity duration-250 ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <HeliumLogo animated className="w-24 h-24" />
    </div>
  );
};
