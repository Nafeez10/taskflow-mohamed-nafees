import { AnimatedUnderline } from '@/components/ui/animated-underline';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { SDE_INFO } from '@/constants/sdeInfo';
import { Briefcase, Code2 } from 'lucide-react';

const LinkedInIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-4 w-4"
    aria-hidden="true"
  >
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect width="4" height="12" x="2" y="9" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

export const DeveloperFooter = () => {
  return (
    <div className="mt-6 flex items-center justify-center text-sm text-muted-foreground">
      <span>Engineered by</span>
      <HoverCard>
        <HoverCardTrigger
          href={SDE_INFO.linkedinUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group ml-1.5 cursor-pointer outline-none"
        >
          <AnimatedUnderline className="font-semibold text-foreground">
            {SDE_INFO.name}
          </AnimatedUnderline>
        </HoverCardTrigger>
        <HoverCardContent side="top" className="w-64">
          <div className="space-y-2 text-left">
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-muted text-foreground">
                  <Code2 className="h-3.5 w-3.5" />
                </span>
                {SDE_INFO.name}
              </h4>
              <a
                href={SDE_INFO.linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                title="LinkedIn Profile"
                aria-label="LinkedIn Profile"
              >
                <LinkedInIcon />
              </a>
            </div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Briefcase className="h-3.5 w-3.5 shrink-0" />
              {SDE_INFO.title}
            </p>
          </div>
        </HoverCardContent>
      </HoverCard>
    </div>
  );
};
