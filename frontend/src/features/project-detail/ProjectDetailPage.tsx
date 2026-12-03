import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useOrganization } from '@/api/routes/OrganizationsAPI';
import { useProject, useProjectMembers, ProjectsAPI } from '@/api/routes/ProjectsAPI';
import { useTasks } from '@/api/routes/TasksAPI';
import { useAuth } from '@/context/AuthContext';
import KanbanBoard from '@/components/kanban/KanbanBoard';
import TaskFilters from '@/components/tasks/TaskFilters';
import ContributorManager from '@/components/projects/ContributorManager';
import EditProjectDialog from '@/components/projects/EditProjectDialog';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import Navbar from '@/components/layout/Navbar';
import type { TaskFilterPayload as Filters } from '@/api/routes/TasksAPI';
import { hasPermission } from '@/constants/rbac';
import { getInitials } from '@/utils/user';
import { ChevronLeft, Users, MoreHorizontal, Pencil, Trash2, Settings } from 'lucide-react';
import { toast } from 'sonner';

const MAX_HEADER_AVATARS = 4;

const ProjectDetailPage = () => {
  const { orgId, id } = useParams<{ orgId: string; id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [filters, setFilters] = useState<Filters>({});
  const [contributorManagerOpen, setContributorManagerOpen] = useState(false);
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);

  const { organization } = useOrganization(orgId);
  const {
    project,
    isLoading: projectLoading,
    error: projectError,
    mutate: mutateProject,
  } = useProject(id);

  const { allMembers, isLoading: membersLoading, mutate: refreshMembers } = useProjectMembers(id);

  const {
    tasks,
    isLoading: tasksLoading,
    error: tasksError,
    mutate: mutateTasks,
  } = useTasks(id, filters);

  const handleDeleteProject = async () => {
    if (!id || !orgId) return;
    try {
      await ProjectsAPI.delete(id);
      toast.success('Project deleted');
      navigate(`/orgs/${orgId}/projects`);
    } catch {
      toast.error('Failed to delete project');
    }
  };

  const perms = project?.my_permissions ?? [];
  const canUpdateProject = hasPermission(perms, 'PROJECT_UPDATE');
  const canDeleteProject = hasPermission(perms, 'PROJECT_DELETE');
  const canManageMembers = hasPermission(perms, 'PROJECT_MANAGE_MEMBERS');
  const canManageColumns = hasPermission(perms, 'PROJECT_MANAGE_COLUMNS');
  const canCreateTask = hasPermission(perms, 'TASK_CREATE');
  const canEditTask = hasPermission(perms, 'TASK_EDIT');
  const canAssignTask = hasPermission(perms, 'TASK_ASSIGN');
  const canDeleteTask = hasPermission(perms, 'TASK_DELETE');

  const columns = project?.columns ?? [];
  const visibleMembers = allMembers.slice(0, MAX_HEADER_AVATARS);
  const overflowCount = allMembers.length - MAX_HEADER_AVATARS;
  const resolvedOrgId = orgId ?? project?.organization_id ?? '';

  if (projectError) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container mx-auto px-4 py-20 text-center text-destructive">
          Project not found or access denied.{' '}
          <button
            onClick={() => navigate(resolvedOrgId ? `/orgs/${resolvedOrgId}/projects` : '/organizations')}
            className="underline"
          >
            Go back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="container mx-auto px-4 py-8">
        <div className="mb-6">
          <Link
            to={resolvedOrgId ? `/orgs/${resolvedOrgId}/projects` : '/organizations'}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3"
          >
            <ChevronLeft className="h-4 w-4" />
            {organization?.name ? `${organization.name} · Projects` : 'Projects'}
          </Link>

          {projectLoading ? (
            <div className="space-y-2">
              <div className="h-7 bg-muted animate-pulse rounded w-48" />
              <div className="h-4 bg-muted animate-pulse rounded w-72" />
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold">{project?.name}</h1>

                {(canUpdateProject || canDeleteProject || canManageMembers) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger className="flex items-center justify-center h-7 w-7 rounded-md hover:bg-accent transition-colors outline-none text-muted-foreground hover:text-foreground">
                      <MoreHorizontal className="h-4 w-4" />
                      <span className="sr-only">Project options</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      {resolvedOrgId && id && (
                        <DropdownMenuItem
                          onClick={() =>
                            navigate(`/orgs/${resolvedOrgId}/projects/${id}/settings`)
                          }
                        >
                          <Settings className="h-3.5 w-3.5 mr-2" />
                          Project Settings &amp; RBAC
                        </DropdownMenuItem>
                      )}
                      {canUpdateProject && (
                        <DropdownMenuItem onClick={() => setEditProjectOpen(true)}>
                          <Pencil className="h-3.5 w-3.5 mr-2" />
                          Quick Edit
                        </DropdownMenuItem>
                      )}
                      {canDeleteProject && (
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => setDeleteProjectOpen(true)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-2" />
                          Delete Project
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {project?.description && (
                <p className="text-muted-foreground text-sm mt-1">{project.description}</p>
              )}

              {!membersLoading && (
                <div className="flex items-center gap-3 mt-3">
                  {allMembers.length > 0 && (
                    <AvatarGroup>
                      {visibleMembers.map((member) => (
                        <Avatar key={member.id} size="sm">
                          <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                        </Avatar>
                      ))}
                      {overflowCount > 0 && (
                        <AvatarGroupCount className="size-6 text-xs">
                          +{overflowCount}
                        </AvatarGroupCount>
                      )}
                    </AvatarGroup>
                  )}

                  {allMembers.length > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {allMembers.length} {allMembers.length === 1 ? 'member' : 'members'}
                    </span>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7 gap-1"
                    onClick={() => setContributorManagerOpen(true)}
                  >
                    <Users className="h-3 w-3" />
                    {canManageMembers ? 'Manage Members' : 'View Members'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {allMembers.length > 0 && (
          <div className="flex items-center gap-3 mb-4">
            <TaskFilters
              filters={filters}
              onChange={setFilters}
              members={allMembers}
              currentUserId={user?.id}
            />
          </div>
        )}

        {(projectLoading || tasksLoading) && (
          <div className="flex gap-4 overflow-x-hidden">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="w-72 shrink-0 rounded-xl bg-muted/40 border p-3 space-y-2">
                <div className="h-4 bg-muted animate-pulse rounded w-1/2" />
                {Array.from({ length: 2 }).map((_, j) => (
                  <div key={j} className="rounded-lg border bg-card p-3 space-y-2">
                    <div className="h-3 bg-muted animate-pulse rounded w-3/4" />
                    <div className="h-3 bg-muted animate-pulse rounded w-1/2" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {tasksError && !tasksLoading && (
          <p className="text-center py-12 text-destructive text-sm">Failed to load tasks.</p>
        )}

        {!projectLoading && !tasksLoading && !tasksError && columns.length > 0 && id && (
          <KanbanBoard
            projectId={id}
            columns={columns}
            tasks={tasks}
            projectMembers={allMembers}
            canManageColumns={canManageColumns}
            canCreateTask={canCreateTask}
            canEditTask={canEditTask}
            canAssignTask={canAssignTask}
            canDeleteTask={canDeleteTask}
            mutateTasks={mutateTasks}
            onColumnsChange={() => void mutateProject()}
          />
        )}
      </main>

      {id && resolvedOrgId && (
        <ContributorManager
          open={contributorManagerOpen}
          onClose={() => setContributorManagerOpen(false)}
          orgId={resolvedOrgId}
          projectId={id}
          canManageMembers={canManageMembers}
          allMembers={allMembers}
          onMembersChange={() => void refreshMembers()}
        />
      )}

      {project && (
        <EditProjectDialog
          open={editProjectOpen}
          onClose={() => setEditProjectOpen(false)}
          project={project}
          onUpdated={() => void mutateProject()}
        />
      )}

      <ConfirmDialog
        open={deleteProjectOpen}
        onCancel={() => setDeleteProjectOpen(false)}
        title="Delete project?"
        description="This will permanently delete the project and all its tasks. This action cannot be undone."
        confirmLabel="Delete Project"
        destructive
        onConfirm={() => void handleDeleteProject()}
      />
    </div>
  );
};

export default ProjectDetailPage;
