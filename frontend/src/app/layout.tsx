import type { Metadata } from 'next';
import { envConfig } from '@/config/envConfig';
import { RailBootstrap } from '@/components/RailBootstrap';
import './globals.css';

export const metadata: Metadata = {
  title: `${envConfig.appName} — Transit Assistant`,
  description:
    'Winter fog resilient Indian Railways connection guardian, sleep alarm & last-mile companion.',
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Wix+Madefor+Display:wght@600;700&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Radio+Canada+Big:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Red+Hat+Mono:wght@500&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
          rel="stylesheet"
        />
      </head>
      <body className="bg-light-surface text-light-on-surface font-body antialiased">
        <RailBootstrap>
          <div className="min-h-screen w-full max-w-md md:max-w-5xl mx-auto bg-light-surface flex flex-col relative md:border-x md:border-light-outline-variant/60">
            {children}
          </div>
        </RailBootstrap>
      </body>
    </html>
  );
}
