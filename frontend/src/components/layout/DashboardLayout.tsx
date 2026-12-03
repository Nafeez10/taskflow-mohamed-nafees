import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useOrganizations } from '@/api/routes/OrganizationsAPI';
import { useMyInvitations } from '@/api/routes/InvitationsAPI';
import AppSidebar from '@/components/layout/AppSidebar';
import { ThemeToggle } from '@/components/theme-toggle';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { getInitials } from '@/utils/user';
import { CheckSquare, LogOut, Mail, Menu } from 'lucide-react';

const resolveHeaderLabel = (pathname: string, orgName?: string): string => {
  if (pathname === '/organizations') return 'Organizations';
  if (pathname === '/invitations') return 'Invitations';
  if (pathname === '/my-tasks') return 'My Tasks';
  if (pathname.endsWith('/settings')) {
    return orgName ? `${orgName} · Settings` : 'Settings';
  }
  if (pathname.includes('/projects/')) {
    return orgName ? `${orgName} · Project Board` : 'Project Board';
  }
  if (pathname.includes('/projects')) {
    return orgName ? `${orgName} · Projects` : 'Projects';
  }
  return 'TaskSetter';
};

const DashboardLayout = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { orgId } = useParams<{ orgId?: string }>();
  const { organizations } = useOrganizations();
  const { invitations } = useMyInvitations();

  const currentOrg = orgId ? organizations.find((o) => o.id === orgId) : undefined;
  const headerTitle = resolveHeaderLabel(pathname, currentOrg?.name);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-dvh flex bg-background">
      {/* Desktop persistent sidebar */}
      <aside
        aria-label="Workspace navigation"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col sticky top-0 h-dvh border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
      >
        <AppSidebar onRequestLogout={() => setLogoutOpen(true)} />
      </aside>

      {/* Mobile slide-over navigation drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-64 p-0 gap-0 bg-sidebar text-sidebar-foreground border-sidebar-border"
        >
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          <AppSidebar
            onNavigate={() => setMobileOpen(false)}
            onRequestLogout={() => setLogoutOpen(true)}
          />
        </SheetContent>
      </Sheet>

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b bg-background/95 backdrop-blur-xs px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="lg:hidden relative"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
              {invitations.length > 0 && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-primary" />
              )}
            </Button>

            <Link
              to="/organizations"
              className="flex lg:hidden items-center gap-1.5 font-semibold text-sm shrink-0"
            >
              <CheckSquare className="h-4 w-4" />
              <span>TaskSetter</span>
            </Link>

            <span className="hidden lg:block text-sm font-medium text-muted-foreground truncate">
              {headerTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {invitations.length > 0 && pathname !== '/invitations' && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                render={<Link to="/invitations" />}
              >
                <Mail className="h-3.5 w-3.5 text-primary" />
                <span className="hidden sm:inline">Invitations</span>
                <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                  {invitations.length}
                </Badge>
              </Button>
            )}

            <ThemeToggle />

            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 h-8 px-2 rounded-md hover:bg-accent transition-colors outline-none cursor-pointer">
                <Avatar className="h-7 w-7">
                  <AvatarFallback className="text-xs">{getInitials(user?.name)}</AvatarFallback>
                </Avatar>
                <span className="text-sm hidden sm:block max-w-32 truncate">{user?.name}</span>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => navigate('/invitations')}
                  className="cursor-pointer justify-between"
                >
                  <span className="flex items-center">
                    <Mail className="mr-2 h-4 w-4" />
                    Invitations
                  </span>
                  {invitations.length > 0 && (
                    <Badge variant="secondary" className="ml-2 h-4 px-1 text-[10px]">
                      {invitations.length}
                    </Badge>
                  )}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setLogoutOpen(true)}
                  className="text-destructive focus:text-destructive cursor-pointer"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 min-w-0">
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        open={logoutOpen}
        title="Log out of TaskSetter?"
        description="Are you sure you want to log out? You will need to sign in again to access your workspaces."
        confirmLabel="Log out"
        destructive
        onCancel={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          void handleLogout();
        }}
      />
    </div>
  );
};

export default DashboardLayout;

