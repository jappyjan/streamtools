import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";
import type { AlertsConfig, AlertTypeConfig } from "./types";

interface AlertStyleControlsProps {
  config: AlertsConfig;
  onChange: (config: AlertsConfig) => void;
}

const alertTypeLabels: Record<string, string> = {
  follow: 'New Follower',
  subscription: 'Subscription',
  giftSub: 'Gift Subs',
  cheer: 'Bits/Cheer',
  raid: 'Raid',
};

function AlertTypeSection({ type, typeConfig, onChange }: { type: string; typeConfig: AlertTypeConfig; onChange: (c: AlertTypeConfig) => void }) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="w-full justify-between px-4 py-3">
          <span>{alertTypeLabels[type]}</span>
          <ChevronDown className="h-4 w-4" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4 space-y-3">
        <div className="flex items-center justify-between">
          <Label>Enabled</Label>
          <Switch checked={typeConfig.enabled} onCheckedChange={(v) => onChange({ ...typeConfig, enabled: v })} />
        </div>
        <div className="space-y-1">
          <Label>Message Template</Label>
          <Input value={typeConfig.messageTemplate} onChange={(e) => onChange({ ...typeConfig, messageTemplate: e.target.value })} />
          <p className="text-xs text-muted-foreground">Variables: {'{user}'}, {'{amount}'}, {'{tier}'}, {'{viewers}'}, {'{message}'}</p>
        </div>
        <div className="space-y-1">
          <Label>Alert Image URL</Label>
          <Input value={typeConfig.imageUrl} onChange={(e) => onChange({ ...typeConfig, imageUrl: e.target.value })} placeholder="https://..." />
        </div>
        <div className="space-y-1">
          <Label>Duration: {(typeConfig.duration / 1000).toFixed(1)}s</Label>
          <Slider value={[typeConfig.duration]} onValueChange={([v]) => onChange({ ...typeConfig, duration: v })} min={1000} max={15000} step={500} />
        </div>
        <div className="space-y-1">
          <Label>Sound URL (optional)</Label>
          <Input value={typeConfig.soundUrl} onChange={(e) => onChange({ ...typeConfig, soundUrl: e.target.value })} placeholder="https://..." />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export default function AlertStyleControls({ config, onChange }: AlertStyleControlsProps) {
  const updateStyle = (updates: Partial<AlertsConfig['style']>) => onChange({ ...config, style: { ...config.style, ...updates } });
  const updateAnimation = (updates: Partial<AlertsConfig['animation']>) => onChange({ ...config, animation: { ...config.animation, ...updates } });
  const updateEffects = (updates: Partial<AlertsConfig['effects']>) => onChange({ ...config, effects: { ...config.effects, ...updates } });
  const updateAlertType = (type: string, typeConfig: AlertTypeConfig) => onChange({ ...config, alertTypes: { ...config.alertTypes, [type]: typeConfig } });

  return (
    <div className="space-y-4">
      {/* Alert Types */}
      <Card>
        <CardHeader><CardTitle className="text-base">Alert Types</CardTitle></CardHeader>
        <CardContent className="p-0 divide-y divide-border">
          {Object.entries(config.alertTypes).map(([type, typeConfig]) => (
            <AlertTypeSection key={type} type={type} typeConfig={typeConfig} onChange={(c) => updateAlertType(type, c)} />
          ))}
        </CardContent>
      </Card>

      {/* Visual Style */}
      <Card>
        <CardHeader><CardTitle className="text-base">Visual Style</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label>Font Family</Label>
            <Select value={config.style.fontFamily} onValueChange={(v) => updateStyle({ fontFamily: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="sans">Sans-serif</SelectItem>
                <SelectItem value="serif">Serif</SelectItem>
                <SelectItem value="mono">Monospace</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Username Size: {config.style.usernameFontSize}px</Label>
              <Slider value={[config.style.usernameFontSize]} onValueChange={([v]) => updateStyle({ usernameFontSize: v })} min={16} max={64} />
            </div>
            <div className="space-y-1">
              <Label>Message Size: {config.style.messageFontSize}px</Label>
              <Slider value={[config.style.messageFontSize]} onValueChange={([v]) => updateStyle({ messageFontSize: v })} min={12} max={48} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Primary Color</Label>
              <div className="flex gap-2">
                <Input type="color" value={config.style.primaryColor} onChange={(e) => updateStyle({ primaryColor: e.target.value })} className="w-12 h-10 p-1" />
                <Input value={config.style.primaryColor} onChange={(e) => updateStyle({ primaryColor: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Accent Color</Label>
              <div className="flex gap-2">
                <Input type="color" value={config.style.secondaryColor} onChange={(e) => updateStyle({ secondaryColor: e.target.value })} className="w-12 h-10 p-1" />
                <Input value={config.style.secondaryColor} onChange={(e) => updateStyle({ secondaryColor: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <Label>Text Shadow</Label>
            <Switch checked={config.style.textShadow} onCheckedChange={(v) => updateStyle({ textShadow: v })} />
          </div>
          <div className="flex items-center justify-between">
            <Label>Text Glow</Label>
            <Switch checked={config.style.textGlow} onCheckedChange={(v) => updateStyle({ textGlow: v })} />
          </div>
          {config.style.textGlow && (
            <div className="space-y-1">
              <Label>Glow Color</Label>
              <div className="flex gap-2">
                <Input type="color" value={config.style.textGlowColor} onChange={(e) => updateStyle({ textGlowColor: e.target.value })} className="w-12 h-10 p-1" />
                <Input value={config.style.textGlowColor} onChange={(e) => updateStyle({ textGlowColor: e.target.value })} />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Background Color</Label>
              <div className="flex gap-2">
                <Input type="color" value={config.style.backgroundColor} onChange={(e) => updateStyle({ backgroundColor: e.target.value })} className="w-12 h-10 p-1" />
                <Input value={config.style.backgroundColor} onChange={(e) => updateStyle({ backgroundColor: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>BG Opacity: {config.style.backgroundOpacity}%</Label>
              <Slider value={[config.style.backgroundOpacity]} onValueChange={([v]) => updateStyle({ backgroundOpacity: v })} min={0} max={100} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Width: {config.style.width}px</Label>
              <Slider value={[config.style.width]} onValueChange={([v]) => updateStyle({ width: v })} min={200} max={800} />
            </div>
            <div className="space-y-1">
              <Label>Border Radius: {config.style.borderRadius}px</Label>
              <Slider value={[config.style.borderRadius]} onValueChange={([v]) => updateStyle({ borderRadius: v })} min={0} max={32} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Animations */}
      <Card>
        <CardHeader><CardTitle className="text-base">Animations</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label>Entrance Animation</Label>
            <Select value={config.animation.entrance} onValueChange={(v: any) => updateAnimation({ entrance: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="fade-in">Fade In</SelectItem>
                <SelectItem value="slide-from-top">Slide from Top</SelectItem>
                <SelectItem value="slide-from-bottom">Slide from Bottom</SelectItem>
                <SelectItem value="scale-bounce">Scale Bounce</SelectItem>
                <SelectItem value="flip">Flip</SelectItem>
                <SelectItem value="zoom-spin">Zoom Spin</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Exit Animation</Label>
            <Select value={config.animation.exit} onValueChange={(v: any) => updateAnimation({ exit: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="fade-out">Fade Out</SelectItem>
                <SelectItem value="slide-out">Slide Out</SelectItem>
                <SelectItem value="scale-down">Scale Down</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Animation Duration: {config.animation.animationDuration}ms</Label>
            <Slider value={[config.animation.animationDuration]} onValueChange={([v]) => updateAnimation({ animationDuration: v })} min={100} max={2000} step={50} />
          </div>
          <div className="space-y-1">
            <Label>Alert Position</Label>
            <Select value={config.animation.position} onValueChange={(v: any) => updateAnimation({ position: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="top-center">Top Center</SelectItem>
                <SelectItem value="center">Center</SelectItem>
                <SelectItem value="bottom-center">Bottom Center</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Effects */}
      <Card>
        <CardHeader><CardTitle className="text-base">Effects</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label>Confetti</Label>
            <Switch checked={config.effects.confetti} onCheckedChange={(v) => updateEffects({ confetti: v })} />
          </div>
          {config.effects.confetti && (
            <div className="space-y-3 pl-2 border-l-2 border-border">
              <div className="space-y-1">
                <Label>Style</Label>
                <Select value={config.effects.confettiStyle} onValueChange={(v: any) => updateEffects({ confettiStyle: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cannon">Cannon</SelectItem>
                    <SelectItem value="rain">Rain</SelectItem>
                    <SelectItem value="fireworks">Fireworks</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Particle Count: {config.effects.confettiParticleCount}</Label>
                <Slider value={[config.effects.confettiParticleCount]} onValueChange={([v]) => updateEffects({ confettiParticleCount: v })} min={20} max={300} step={10} />
              </div>
              <div className="space-y-1">
                <Label>Duration: {(config.effects.confettiDuration / 1000).toFixed(1)}s</Label>
                <Slider value={[config.effects.confettiDuration]} onValueChange={([v]) => updateEffects({ confettiDuration: v })} min={1000} max={8000} step={500} />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <Label>Screen Shake</Label>
            <Switch checked={config.effects.screenShake} onCheckedChange={(v) => updateEffects({ screenShake: v })} />
          </div>
          {config.effects.screenShake && (
            <div className="space-y-3 pl-2 border-l-2 border-border">
              <div className="space-y-1">
                <Label>Intensity: {config.effects.screenShakeIntensity}</Label>
                <Slider value={[config.effects.screenShakeIntensity]} onValueChange={([v]) => updateEffects({ screenShakeIntensity: v })} min={1} max={20} />
              </div>
              <div className="space-y-1">
                <Label>Duration: {config.effects.screenShakeDuration}ms</Label>
                <Slider value={[config.effects.screenShakeDuration]} onValueChange={([v]) => updateEffects({ screenShakeDuration: v })} min={100} max={2000} step={100} />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <Label>Glow Pulse</Label>
            <Switch checked={config.effects.glowPulse} onCheckedChange={(v) => updateEffects({ glowPulse: v })} />
          </div>
          {config.effects.glowPulse && (
            <div className="space-y-1 pl-2 border-l-2 border-border">
              <Label>Glow Color</Label>
              <div className="flex gap-2">
                <Input type="color" value={config.effects.glowColor} onChange={(e) => updateEffects({ glowColor: e.target.value })} className="w-12 h-10 p-1" />
                <Input value={config.effects.glowColor} onChange={(e) => updateEffects({ glowColor: e.target.value })} />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <Label>Particle Burst</Label>
            <Switch checked={config.effects.particleBurst} onCheckedChange={(v) => updateEffects({ particleBurst: v })} />
          </div>
          {config.effects.particleBurst && (
            <div className="space-y-3 pl-2 border-l-2 border-border">
              <div className="space-y-1">
                <Label>Particle Type</Label>
                <Select value={config.effects.particleType} onValueChange={(v: any) => updateEffects({ particleType: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stars">Stars</SelectItem>
                    <SelectItem value="hearts">Hearts</SelectItem>
                    <SelectItem value="sparkles">Sparkles</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Count: {config.effects.particleCount}</Label>
                <Slider value={[config.effects.particleCount]} onValueChange={([v]) => updateEffects({ particleCount: v })} min={10} max={100} step={5} />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
