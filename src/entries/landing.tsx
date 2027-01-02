import React, { useEffect, useState } from 'react';
import { hydrateRoot } from 'react-dom/client';
import Landing from '../landing/Landing';
import { getConfig } from '../lib/auth';
import { registerSW } from './pwa';

export function LandingApp({ initialBookingUrl = '' }: { initialBookingUrl?: string }) {
  const [bookingUrl, setBookingUrl] = useState(initialBookingUrl);
  const [contact, setContact] = useState({ phone: '', whatsapp: '' });
  useEffect(() => {
    getConfig().then((c) => {
      if (c.bookingUrl) setBookingUrl(c.bookingUrl);
      setContact({ phone: c.contactPhone ?? '', whatsapp: c.contactWhatsapp ?? '' });
    });
  }, []);
  return <Landing bookingUrl={bookingUrl} contactPhone={contact.phone} contactWhatsapp={contact.whatsapp} />;
}

if (typeof document !== 'undefined') {
  hydrateRoot(document.getElementById('root')!, <LandingApp />);
  registerSW();
}
