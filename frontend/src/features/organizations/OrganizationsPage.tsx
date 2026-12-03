import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import OrganizationCard from '@/components/organizations/OrganizationCard';
import CreateOrganizationDialog from '@/components/organizations/CreateOrganizationDialog';
import { useOrganizations } from '@/api/routes/OrganizationsAPI';
import { Building2, Plus } from 'lucide-react';

const OrganizationsSkeleton = () => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="border rounded-lg p-6 space-y-3">
        <div className="h-4 bg-muted animate-pulse rounded w-3/4" />
        <div className="h-3 bg-muted animate-pulse rounded w-full" />
        <div className="h-3 bg-muted animate-pulse rounded w-2/3" />
      </div>
    ))}
  </div>
);

const OrganizationsPage = () => {
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);

  const { organizations, isLoading, error, mutate } = useOrganizations();

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Organizations</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Select an organization workspace or create a new one
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4 mr-1" />
          New Organization
        </Button>
      </div>

      {isLoading && <OrganizationsSkeleton />}

        {error && !isLoading && (
          <div className="text-center py-12 text-destructive text-sm">
            Failed to load organizations. Please refresh and try again.
          </div>
        )}

        {!isLoading && !error && organizations.length === 0 && (
          <div className="text-center py-20 text-muted-foreground border rounded-xl bg-muted/20">
            <Building2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="text-lg font-medium text-foreground">No organizations yet</p>
            <p className="text-sm mt-1 max-w-md mx-auto">
              Create your first organization to start creating projects and inviting contributors, or
              accept an invitation link sent to your email.
            </p>
            <Button className="mt-5" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4 mr-1" />
              Create Organization
            </Button>
          </div>
        )}

        {!isLoading && !error && organizations.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {organizations.map((org) => (
              <OrganizationCard key={org.id} organization={org} />
            ))}
          </div>
        )}

      <CreateOrganizationDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        mutate={mutate}
        onCreated={(orgId) => navigate(`/orgs/${orgId}/projects`)}
      />
    </div>
  );
};

export default OrganizationsPage;

