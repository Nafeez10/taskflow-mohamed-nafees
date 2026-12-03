import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useOrganization } from '@/api/routes/OrganizationsAPI';
import { useProjects } from '@/api/routes/ProjectsAPI';
import { useAuth } from '@/context/AuthContext';
import ProjectCard from '@/components/projects/ProjectCard';
import CreateProjectDialog from '@/components/projects/CreateProjectDialog';
import Navbar from '@/components/layout/Navbar';
import { hasPermission } from '@/constants/rbac';
import { ChevronLeft, FolderOpen, Plus, Settings } from 'lucide-react';

const ProjectsSkeleton = () => (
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

const ProjectsPage = () => {
  const { orgId } = useParams<{ orgId: string }>();
  const [createOpen, setCreateOpen] = useState(false);

  const { organization, isLoading: orgLoading, error: orgError } = useOrganization(orgId);
  const { projects, isLoading, error, mutate } = useProjects(orgId);
  const { user } = useAuth();

  const canCreateProject = hasPermission(organization?.my_permissions, 'ORG_CREATE_PROJECT');
  const canOpenSettings =
    hasPermission(organization?.my_permissions, 'ORG_UPDATE') ||
    hasPermission(organization?.my_permissions, 'ORG_MANAGE_MEMBERS') ||
    hasPermission(organization?.my_permissions, 'ORG_DELETE');

  const ownedProjects = projects.filter((p) => p.owner_id === user?.id);
  const contributedProjects = projects.filter((p) => p.owner_id !== user?.id);

  if (orgError) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container mx-auto px-4 py-20 text-center text-destructive">
          Organization not found or access denied.{' '}
          <Link to="/organizations" className="underline">
            Back to Organizations
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="container mx-auto px-4 py-8">
        <Link
          to="/organizations"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3"
        >
          <ChevronLeft className="h-4 w-4" />
          Organizations
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold">
              {orgLoading ? 'Loading workspace…' : organization?.name ?? 'Projects'}
            </h1>
            {organization?.description && (
              <p className="text-sm text-muted-foreground mt-0.5">{organization.description}</p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canOpenSettings && orgId && (
              <Button variant="outline" onClick={() => undefined} render={<Link to={`/orgs/${orgId}/settings`} />}>
                <Settings className="h-4 w-4 mr-1.5" />
                Org Settings
              </Button>
            )}

            {canCreateProject && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />
                New Project
              </Button>
            )}
          </div>
        </div>

        {(isLoading || orgLoading) && <ProjectsSkeleton />}

        {error && !isLoading && (
          <div className="text-center py-12 text-destructive text-sm">
            Failed to load projects. Please refresh and try again.
          </div>
        )}

        {!isLoading && !orgLoading && !error && projects.length === 0 && (
          <div className="text-center py-20 text-muted-foreground border rounded-xl bg-muted/20">
            <FolderOpen className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="text-lg font-medium text-foreground">No projects available</p>
            <p className="text-sm mt-1">
              {canCreateProject
                ? 'Create your first project in this organization to get started.'
                : 'Projects you are invited to inside this organization will appear here.'}
            </p>
            {canCreateProject && (
              <Button className="mt-4" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />
                New Project
              </Button>
            )}
          </div>
        )}

        {!isLoading && !error && projects.length > 0 && (
          <div className="space-y-8">
            {ownedProjects.length > 0 && (
              <section>
                {contributedProjects.length > 0 && (
                  <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                    My Projects
                  </h2>
                )}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {ownedProjects.map((project) => (
                    <ProjectCard key={project.id} project={project} isContributor={false} />
                  ))}
                </div>
              </section>
            )}

            {contributedProjects.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  Contributing To
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {contributedProjects.map((project) => (
                    <ProjectCard key={project.id} project={project} isContributor={true} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {orgId && (
        <CreateProjectDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          orgId={orgId}
          mutate={mutate}
        />
      )}
    </div>
  );
};

export default ProjectsPage;
