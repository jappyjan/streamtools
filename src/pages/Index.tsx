import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Timer, Zap, Eye, ArrowRight } from "lucide-react";

export default function Index() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard");
    }
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold">StreamKit</h1>
          <Button onClick={() => navigate("/auth")}>
            Get Started
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-16">
        <section className="text-center mb-20">
          <h2 className="text-5xl font-bold mb-6">
            Professional Stream Overlays
          </h2>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            Create beautiful, interactive widgets for your Twitch streams. Configure them in real-time with live updates.
          </p>
          <Button size="lg" onClick={() => navigate("/auth")}>
            Start Creating
            <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </section>

        <section className="grid md:grid-cols-3 gap-8 mb-20">
          <div className="text-center p-6 rounded-lg border border-border bg-card">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
              <Timer className="h-8 w-8 text-primary" />
            </div>
            <h3 className="text-xl font-semibold mb-2">Configurable Timers</h3>
            <p className="text-muted-foreground">
              Countdown or count-up timers with customizable styles and durations
            </p>
          </div>

          <div className="text-center p-6 rounded-lg border border-border bg-card">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
              <Zap className="h-8 w-8 text-primary" />
            </div>
            <h3 className="text-xl font-semibold mb-2">Real-Time Updates</h3>
            <p className="text-muted-foreground">
              Changes reflect instantly on your stream overlay without refresh
            </p>
          </div>

          <div className="text-center p-6 rounded-lg border border-border bg-card">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-4">
              <Eye className="h-8 w-8 text-primary" />
            </div>
            <h3 className="text-xl font-semibold mb-2">Transparent Overlays</h3>
            <p className="text-muted-foreground">
              Perfect for OBS and streaming software with no background
            </p>
          </div>
        </section>

        <section className="text-center bg-card border border-border rounded-lg p-12">
          <h3 className="text-3xl font-bold mb-4">Ready to Level Up Your Stream?</h3>
          <p className="text-muted-foreground mb-6">
            Create your first widget in seconds
          </p>
          <Button size="lg" onClick={() => navigate("/auth")}>
            Get Started Now
            <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </section>
      </main>

      <footer className="border-t border-border mt-20">
        <div className="container mx-auto px-4 py-8 text-center text-muted-foreground">
          <p>StreamKit - Professional stream overlays made simple</p>
        </div>
      </footer>
    </div>
  );
}