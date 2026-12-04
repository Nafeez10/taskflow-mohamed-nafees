import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { AuthAPI } from '@/api/routes/AuthAPI';
import InputContainer from '@/components/ui/InputContainer';
import { useAuth } from '@/context/AuthContext';
import { loginSchema } from '@/schemas/auth';
import { ColdStartToast } from '@/components/ui/cold-start-toast';
import { DeveloperFooter } from '@/components/layout/DeveloperFooter';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';
import { buildRegisterPath, buildVerifyEmailPath, sanitizeRedirectPath } from '@/utils/redirect';
import { CheckSquare } from 'lucide-react';

type FormData = import('zod').infer<typeof loginSchema>;

const LoginPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const redirect = sanitizeRedirectPath(searchParams.get('redirect'));

  const [serverError, setServerError] = useState('');
  const { login, isLoading: authLoading } = useAuth();

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { emailOrUsername: '', password: '' },
  });

  const showColdStart = useDelayedFlag(isSubmitting || authLoading);

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      const res = await AuthAPI.login(data);
      login(res.accessToken, res.user, res.refreshToken);
      if (!res.user.email_verified) {
        navigate(buildVerifyEmailPath({ redirect }), { replace: true });
        return;
      }
      navigate(redirect || '/organizations', { replace: true });
    } catch {
      setServerError('Invalid email/username or password');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm">
        <Card className="w-full">
        <CardHeader className="text-center space-y-1 pb-4">
          <div className="flex justify-center mb-2">
            <CheckSquare className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">TaskSetter</CardTitle>
          <CardDescription>Sign in to your account</CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Controller
              control={control}
              name="emailOrUsername"
              render={({ field }) => (
                <InputContainer title="Email or Username" error={errors.emailOrUsername?.message}>
                  <Input
                    {...field}
                    id="emailOrUsername"
                    type="text"
                    placeholder="you@example.com or username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </InputContainer>
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <div className="space-y-1">
                  <InputContainer title="Password" error={errors.password?.message}>
                    <PasswordInput
                      {...field}
                      id="password"
                      autoComplete="current-password"
                    />
                  </InputContainer>
                  <div className="flex justify-end">
                    <Link
                      to="/forgot-password"
                      className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2"
                    >
                      Forgot password?
                    </Link>
                  </div>
                </div>
              )}
            />

            {serverError && <p className="text-sm text-destructive text-center">{serverError}</p>}

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign In'}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground mt-4">
            Don&apos;t have an account?{' '}
            <Link to={buildRegisterPath(redirect)} className="underline text-foreground">
              Register
            </Link>
          </p>
        </CardContent>
      </Card>
      <DeveloperFooter />
      </div>
      <ColdStartToast visible={showColdStart} />
    </div>
  );
};

export default LoginPage;
