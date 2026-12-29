import { useState } from 'react';
import { ChevronDown, MessageCircle, Phone } from 'lucide-react';
import type { PropertySettings } from '../types';
import { formatTime12h, toTelHref, toWhatsAppHref } from '../lib/format';
import { Reveal } from './Reveal';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

interface FaqSectionProps {
  settings: PropertySettings;
}

export function FaqSection({ settings }: FaqSectionProps) {
  const [openId, setOpenId] = useState<string | null>('check-in');

  const checkInLabel = formatTime12h(settings.defaultCheckInTime);
  const checkOutLabel = formatTime12h(settings.defaultCheckOutTime);

  const items: FaqItem[] = [
    {
      id: 'check-in',
      question: 'What are your check-in and check-out times?',
      answer: `Standard check-in is from ${checkInLabel} and check-out is by ${checkOutLabel}. Need an early arrival or late check-out? Call or WhatsApp us ahead of time and we will gladly adjust your schedule whenever the suite is free.`,
    },
    {
      id: 'payments',
      question: 'Do I need to pay a deposit when booking online?',
      answer: 'No deposit is required. You can reserve your dates online in minutes and receive an instant booking reference, then pay comfortably on arrival via cash, M-Pesa, or bank transfer. Your total is always shown clearly before you confirm.',
    },
    {
      id: 'parking',
      question: 'Is parking available and is the compound secure?',
      answer: `Yes. Sondeep Air BnB sits inside a calm, gated residential compound in ${settings.locationLabel} with free on-site parking available for guests throughout their stay.`,
    },
    {
      id: 'cancellation',
      question: 'What is your cancellation policy?',
      answer: `You can cancel free of charge up to ${settings.freeCancellationHours} hours before check-in. Simply enter your booking reference and phone number in the Manage Your Stay section below to look up your reservation or cancel immediately.`,
    },
    {
      id: 'amenities',
      question: 'What is included inside the suites?',
      answer: 'Each suite is kept spotless and stocked with reliable Wi-Fi, Smart TV, hot showers, fresh cotton bedding, and everyday essentials for a restful stay—whether you are visiting the Seminary, Dedan Kimathi University, family, or working remotely.',
    },
    {
      id: 'directions',
      question: 'How do I get directions or reach the host on arrival?',
      answer: `Use the map section below to open directions right to our gate in Kimathi, Nyeri. Call or WhatsApp ${settings.primaryPhone} or ${settings.secondaryPhone} when you are nearby and our host will meet you for a smooth check-in.`,
    },
  ];

  const toggle = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section
      id="faq"
      className="border-t border-[#DDE3DF] bg-white py-16 transition-colors duration-200 dark:border-[#1E3A30] dark:bg-[#081410] md:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
          <Reveal className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-wider text-[#9A7421] dark:text-[#E5C773]">
              Common Questions
            </p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#0F3D2E] dark:text-[#E8F0EC] md:text-4xl">
              Good to know before you arrive
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#52615A] dark:text-[#A7B8B0]">
              Quick answers about check-in timing, parking, payments, and flexible cancellations at Sondeep Air BnB.
            </p>

            <div className="mt-7 rounded-2xl border border-[#DDE3DF] bg-[#F7F8F6] p-5 dark:border-[#1E3A30] dark:bg-[#0D1E18]">
              <p className="text-sm font-semibold text-[#0F3D2E] dark:text-[#E8F0EC]">
                Still have a question?
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#52615A] dark:text-[#A7B8B0]">
                Reach our team directly for custom check-in times, extended stays, or local directions.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <a
                  href={toTelHref(settings.primaryPhone)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0F3D2E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#164E3B] dark:bg-[#C69C3A] dark:text-[#0A291F] dark:hover:bg-[#D8B55B]"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0" />
                  <span className="tabular-nums">{settings.primaryPhone}</span>
                </a>
                <a
                  href={toWhatsAppHref(
                    settings.primaryPhone,
                    'Hello Sondeep Air BnB, I have a quick question about a stay.',
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#CFD7D2] bg-white px-4 py-2 text-xs font-semibold text-[#0F3D2E] transition-colors hover:bg-[#EEF3EE] dark:border-[#24463A] dark:bg-[#10261F] dark:text-[#E5C773] dark:hover:bg-[#163329]"
                >
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>
          </Reveal>

          <div className="lg:col-span-7">
            <div className="divide-y divide-[#DDE3DF] rounded-2xl border border-[#DDE3DF] bg-[#FBFBF9] dark:divide-[#1E3A30] dark:border-[#1E3A30] dark:bg-[#0D1E18]">
              {items.map((item, idx) => {
                const isOpen = openId === item.id;
                const panelId = `faq-panel-${item.id}`;
                const triggerId = `faq-trigger-${item.id}`;
                return (
                  <Reveal key={item.id} delayMs={Math.min(idx, 5) * 45}>
                    <div>
                      <h3>
                        <button
                          id={triggerId}
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => toggle(item.id)}
                          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F2F6F3] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C69C3A] dark:hover:bg-[#122820] sm:px-6 sm:py-5"
                        >
                          <span className="text-sm font-semibold text-[#0F3D2E] dark:text-[#E8F0EC] sm:text-[15px]">
                            {item.question}
                          </span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-[#8D6B1D] transition-transform duration-300 dark:text-[#E5C773] ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                            strokeWidth={2}
                          />
                        </button>
                      </h3>
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={triggerId}
                        className={`grid transition-[grid-template-rows] duration-300 ease-out ${
                          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <p className="px-5 pb-5 text-sm leading-relaxed text-[#52615A] dark:text-[#A7B8B0] sm:px-6">
                            {item.answer}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
