import { APIProvider, AdvancedMarker, Map as GoogleMap, Pin } from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { PropertySettings } from '../types';
import { toTelHref, toWhatsAppHref } from '../lib/format';
import { Reveal } from './Reveal';

interface LocationMapProps {
  settings: PropertySettings;
}

export function LocationMap({ settings }: LocationMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const center = { lat: Number(settings.mapLat) || -0.4083, lng: Number(settings.mapLng) || 36.9176 };
  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${center.lat},${center.lng}`,
  )}`;

  return (
    <section id="location" className="bg-[#F7F8F6] py-16 transition-colors duration-200 dark:bg-[#0D1E18] md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
          <Reveal className="flex flex-col justify-between lg:col-span-5">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#8D6B1D] dark:text-[#E5C773]">
                Location & Contact
              </p>
              <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0F3D2E] dark:text-[#E8F0EC] md:text-4xl">
                Find us in Kimathi, Nyeri
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-[#52615A] dark:text-[#A7B8B0]">
                {settings.directionsNote}
              </p>

              <div className="mt-6 space-y-3 border-t border-[#DDE3DF] pt-6 text-sm dark:border-[#1E3A30]">
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0F3D2E] dark:text-[#E5C773]" />
                  <div>
                    <p className="font-semibold text-[#18241E] dark:text-[#E8F0EC]">{settings.locationLabel}</p>
                    <p className="mt-0.5 text-xs text-[#52615A] dark:text-[#A7B8B0]">
                      Peaceful gated neighborhood · Free compound parking
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <a
                  href={toTelHref(settings.primaryPhone)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0F3D2E] px-4 py-2.5 text-sm font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#164E3B] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B] whitespace-nowrap"
                >
                  <Phone className="h-4 w-4 shrink-0" />
                  <span className="tabular-nums">{settings.primaryPhone}</span>
                </a>
                <a
                  href={toWhatsAppHref(
                    settings.primaryPhone,
                    'Hello Sondeep Air BnB, I would like to inquire about availability.',
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#0F3D2E] bg-white px-4 py-2.5 text-sm font-medium text-[#0F3D2E] transition-colors hover:bg-[#E8F0EC] dark:border-[#2B5445] dark:bg-[#10261F] dark:text-[#E5C773] dark:hover:bg-[#163329] whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>WhatsApp Us</span>
                </a>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#52615A] dark:text-[#A7B8B0]">
                <a
                  href={toTelHref(settings.secondaryPhone)}
                  className="underline-offset-4 hover:text-[#0F3D2E] hover:underline dark:hover:text-[#E5C773] tabular-nums"
                >
                  Alt line: {settings.secondaryPhone}
                </a>
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#0F3D2E] underline-offset-4 hover:underline dark:text-[#E5C773]"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </Reveal>

          <Reveal delayMs={120} className="lg:col-span-7">
            <div className="h-[340px] w-full overflow-hidden rounded-2xl border border-[#DDE3DF] bg-[#E8F0EC] dark:border-[#1E3A30] dark:bg-[#10261F] md:h-[400px]">
              {apiKey ? (
                <APIProvider apiKey={apiKey} language="en" region="KE">
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    defaultCenter={center}
                    defaultZoom={14}
                    gestureHandling="cooperative"
                    disableDefaultUI={false}
                    className="h-full w-full"
                  >
                    <AdvancedMarker position={center} title={settings.propertyName}>
                      <Pin background="#0F3D2E" glyphColor="#E5C773" borderColor="#C69C3A" />
                    </AdvancedMarker>
                  </GoogleMap>
                </APIProvider>
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                  <MapPin className="h-9 w-9 text-[#0F3D2E] dark:text-[#E5C773]" strokeWidth={1.5} />
                  <p className="mt-3 font-display text-xl font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">
                    {settings.propertyName}
                  </p>
                  <p className="mt-1 text-sm text-[#52615A] dark:text-[#A7B8B0]">{settings.locationLabel}</p>
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F3D2E] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#164E3B] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
                  >
                    <span>Get Directions</span>
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-[#52615A] dark:text-[#A7B8B0]">
              Approximate pin near St. Paul’s Seminary, Kimathi, Nyeri. Exact gate directions shared on booking confirmation.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
