import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Users, User, ArrowLeft } from "lucide-react";
import { GameRunLogo } from "@/components/GameRunLogo";
import { birthYearForAge, childAgeChoices } from "@/lib/movement-formula";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { signInErrorMessage } from "@/lib/auth-errors";
import { supabase } from "@/integrations/supabase/client";

type UserType = 'parent' | 'child' | null;
type AuthMode = 'signup' | 'signin';

export default function Login() {
  const [userType, setUserType] = useState<UserType>(null);
  const [showForm, setShowForm] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  // A child's age (this calendar year): every age has its own movement formula.
  const [age, setAge] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const { signUp, signIn } = useAuth();

  const handleSelectType = (type: UserType) => {
    setUserType(type);
    setShowForm(true);
  };

  const handleBack = () => {
    if (showForm && authMode === 'signup') {
      setShowForm(false);
      setUserType(null);
    } else if (authMode === 'signin') {
      setAuthMode('signup');
      setShowForm(false);
      setUserType(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (authMode === 'signin') {
        const { error } = await signIn(email.trim(), password);
        if (error) {
          // Say why (wrong password, unconfirmed email, no internet); the details also go to the log.
          console.error("Inloggningen misslyckades:", error);
          toast.error(signInErrorMessage(error));
          setIsLoading(false);
        } else {
          setIsLoading(false);
          toast.success('Välkommen tillbaka till GameRun!');
          // Redirect handled by AuthRedirect in App.tsx
        }
      } else {
        const role = userType ?? "child";
        const childAge = role === "child" ? Number(age) : null;
        if (childAge !== null && !childAge) {
          setIsLoading(false);
          toast.error('Välj din ålder.');
          return;
        }
        const { error, needsConfirmation } = await signUp(email, password, displayName, role, childAge === null ? null : birthYearForAge(childAge));
        setIsLoading(false);
        if (error) {
          toast.error("Kunde inte slutföra begäran. Kontrollera uppgifterna och försök igen.");
        } else if (needsConfirmation) {
          toast.success('Kontot är skapat! Bekräfta via e-post och logga sedan in.');
          setAuthMode('signin');
        } else {
          toast.success('Kontot är skapat!');
        }
      }
    } catch {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      toast.error('Ange din e-postadress först.');
      return;
    }
    const origin = window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://second-life-project-archive.lovable.app';
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });
    if (error) toast.error("Kunde inte slutföra begäran. Kontrollera uppgifterna och försök igen.");
    else toast.success('Kontrollera din e-post för en länk för att återställa lösenordet.');
  };

  const handleSwitchToSignIn = () => {
    setAuthMode('signin');
    setShowForm(true);
  };

  const handleSwitchToSignUp = () => {
    setAuthMode('signup');
    setShowForm(false);
    setUserType(null);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {/* Background orbs - cyan glow */}
      <motion.div
        className="absolute top-20 left-10 hidden dark:block w-72 h-72 rounded-full gradient-activity opacity-30 blur-3xl"
        animate={{ x: [0, 50, 0], y: [0, 30, 0] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute bottom-20 right-10 hidden dark:block w-96 h-96 rounded-full gradient-hero opacity-20 blur-3xl"
        animate={{ x: [0, -40, 0], y: [0, -20, 0] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
      />

      <div className="relative z-10 w-full max-w-md">
        {/* Logo */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-8"
        >
          <GameRunLogo label={null} className="mx-auto mb-4 h-20 w-20 drop-shadow-md" />
          <h1 className="font-display text-3xl font-bold text-foreground">
            Game<span className="text-primary">Run</span>
          </h1>
          <p className="text-muted-foreground mt-2">Rör dig mer, spela mer</p>
        </motion.div>

        {/* Back button */}
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mb-4"
          >
            <Button variant="ghost" size="sm" onClick={handleBack}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Tillbaka
            </Button>
          </motion.div>
        )}

        {/* Select User Type - only show for signup */}
        {!showForm && authMode === 'signup' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            <h2 className="text-center text-xl font-semibold text-foreground mb-6">
              Vem är du?
            </h2>
            
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleSelectType('parent')}
              className="w-full p-6 rounded-2xl bg-card border border-border/50 shadow-card flex items-center gap-4 text-left hover:border-primary/50 transition-colors"
            >
              <div className="w-14 h-14 rounded-2xl gradient-hero flex items-center justify-center shadow-glow-primary">
                <Users className="w-7 h-7 text-primary-foreground" />
              </div>
              <div>
                <h3 className="font-display font-bold text-lg text-foreground">Jag är förälder</h3>
                <p className="text-sm text-muted-foreground">Hantera dina barns skärmtid</p>
              </div>
            </motion.button>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleSelectType('child')}
              className="w-full p-6 rounded-2xl bg-card border border-border/50 shadow-card flex items-center gap-4 text-left hover:border-primary/50 transition-colors"
            >
              <div className="w-14 h-14 rounded-2xl gradient-activity flex items-center justify-center shadow-glow-primary">
                <User className="w-7 h-7 text-primary-foreground" />
              </div>
              <div>
                <h3 className="font-display font-bold text-lg text-foreground">Jag är barn</h3>
                <p className="text-sm text-muted-foreground">Följ din aktivitet och tjäna skärmtid</p>
              </div>
            </motion.button>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Har du redan ett konto?{' '}
              <button 
                onClick={handleSwitchToSignIn}
                className="text-primary hover:underline font-medium"
              >
                Logga in
              </button>
            </p>
          </motion.div>
        )}

        {/* Sign In Form */}
        {showForm && authMode === 'signin' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-card rounded-2xl p-6 shadow-card border border-border/50"
          >
            <h2 className="text-center text-xl font-semibold text-foreground mb-6">
              Välkommen tillbaka
            </h2>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">E-post</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="din@epost.se"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="bg-muted border-border"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Lösenord</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="bg-muted border-border"
                />
              </div>

              <Button
                type="submit"
                className="w-full shadow-glow-primary"
                size="lg"
                disabled={isLoading}
              >
                {isLoading ? 'Loggar in…' : 'Logga in'}
              </Button>
              <button
                type="button"
                onClick={handleForgotPassword}
                className="w-full text-center text-sm text-primary hover:underline"
              >
                Glömt lösenordet?
              </button>
            </form>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Har du inget konto?{' '}
              <button 
                onClick={handleSwitchToSignUp}
                className="text-primary hover:underline font-medium"
              >
                Skapa konto
              </button>
            </p>
          </motion.div>
        )}

        {/* Signup Form */}
        {showForm && authMode === 'signup' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-card rounded-2xl p-6 shadow-card border border-border/50"
          >
            <h2 className="text-center text-xl font-semibold text-foreground mb-6">
              Skapa ditt konto
            </h2>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="displayName">Namn</Label>
                <Input
                  id="displayName"
                  type="text"
                  placeholder="Ditt namn"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  className="bg-muted border-border"
                />
              </div>

              {(userType ?? 'child') === 'child' && (
                <div className="space-y-2">
                  <Label htmlFor="age">Ålder</Label>
                  <select
                    id="age"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    required
                    aria-describedby="age-hint"
                    className="flex h-10 w-full rounded-md border border-border bg-muted px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm"
                  >
                    <option value="" disabled>Välj ålder</option>
                    {childAgeChoices().map((choice) => (
                      <option key={choice} value={choice}>{choice} år</option>
                    ))}
                  </select>
                  <p id="age-hint" className="text-xs text-muted-foreground">
                    Rörelse ger skärmtid efter din ålder. En förälder kan ändra den senare.
                  </p>
                </div>
              )}
              
              <div className="space-y-2">
                <Label htmlFor="email">E-post</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="din@epost.se"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="bg-muted border-border"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Lösenord</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="bg-muted border-border"
                />
              </div>

              <Button
                type="submit"
                className="w-full shadow-glow-primary"
                size="lg"
                disabled={isLoading}
              >
                {isLoading ? 'Skapar konto…' : 'Skapa konto'}
              </Button>
            </form>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Har du redan ett konto?{' '}
              <button 
                onClick={handleSwitchToSignIn}
                className="text-primary hover:underline font-medium"
              >
                Logga in
              </button>
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}
