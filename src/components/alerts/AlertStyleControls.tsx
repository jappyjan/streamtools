import { useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { ChevronDown, Upload, X, Video, Image, Volume2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import type { AlertsConfig, AlertTypeConfig, AlertType, Transition } from "./types";
import { ALERT_TYPES, ALERT_TYPE_LABELS, ALERT_TYPE_VARIABLES } from "./types";

interface AlertStyleControlsProps {
  config: AlertsConfig;
  onChange: (config: AlertsConfig) => void;
}

function AlertTypeSection({
  type,
  typeConfig,
  onChange,
  userId,
}: {
  type: AlertType;
  typeConfig: AlertTypeConfig;
  onChange: (c: AlertTypeConfig) => void;
  userId: string;
}) {
  const { toast } = useToast();
  const videoRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const soundRef = useRef<HTMLInputElement>(null);

  const hasVideo = !!typeConfig.videoUrl;

  const uploadFile = async (file: File, prefix: string): Promise<string | null> => {
    const ext = file.name.split('.').pop() || 'bin';
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('alert-media').upload(path, file);
    if (error) {
      toast({ variant: "destructive", title: "Upload failed", description: error.message });
      return null;
    }
    const { data } = supabase.storage.from('alert-media').getPublicUrl(path);
    return data.publicUrl;
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadFile(file, 'video');
    if (url) onChange({ ...typeConfig, videoUrl: url, imageUrl: '' });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadFile(file, 'image');
    if (url) onChange({ ...typeConfig, imageUrl: url });
  };

  const handleSoundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadFile(file, 'sound');
    if (url) onChange({ ...typeConfig, soundUrl: url });
  };

  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="w-full justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span>{ALERT_TYPE_LABELS[type]}</span>
            {!typeConfig.enabled && <span className="text-xs text-muted-foreground">(disabled)</span>}
          </div>
          <ChevronDown className="h-4 w-4" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4 space-y-4">
        {/* Enable */}
        <div className="flex items-center justify-between">
          <Label>Enabled</Label>
          <Switch checked={typeConfig.enabled} onCheckedChange={(v) => onChange({ ...typeConfig, enabled: v })} />
        </div>

        {/* Message Template */}
        <div className="space-y-1">
          <Label>Message Template</Label>
          <Input value={typeConfig.messageTemplate} onChange={(e) => onChange({ ...typeConfig, messageTemplate: e.target.value })} />
          <p className="text-xs text-muted-foreground">Variables: {ALERT_TYPE_VARIABLES[type]}</p>
        </div>

        {/* Video Upload */}
        <div className="space-y-2">
          <Label className="flex items-center gap-1"><Video className="h-3 w-3" /> Video</Label>
          {typeConfig.videoUrl ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground truncate flex-1">{typeConfig.videoUrl.split('/').pop()}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...typeConfig, videoUrl: '' })}><X className="h-3 w-3" /></Button>
            </div>
          ) : (
            <>
              <input ref={videoRef} type="file" accept="video/mp4,video/webm" className="hidden" onChange={handleVideoUpload} />
              <Button variant="outline" size="sm" onClick={() => videoRef.current?.click()}><Upload className="mr-1 h-3 w-3" />Upload Video</Button>
            </>
          )}
        </div>

        {/* Image Upload (disabled when video is set) */}
        <div className="space-y-2">
          <Label className={`flex items-center gap-1 ${hasVideo ? 'opacity-50' : ''}`}><Image className="h-3 w-3" /> Image / GIF</Label>
          {typeConfig.imageUrl && !hasVideo ? (
            <div className="flex items-center gap-2">
              <img src={typeConfig.imageUrl} alt="" className="h-10 w-10 rounded object-cover" />
              <span className="text-sm text-muted-foreground truncate flex-1">{typeConfig.imageUrl.split('/').pop()}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...typeConfig, imageUrl: '' })}><X className="h-3 w-3" /></Button>
            </div>
          ) : (
            <>
              <input ref={imageRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={hasVideo} />
              <Button variant="outline" size="sm" onClick={() => imageRef.current?.click()} disabled={hasVideo}>
                <Upload className="mr-1 h-3 w-3" />{hasVideo ? 'Disabled (video set)' : 'Upload Image'}
              </Button>
            </>
          )}
        </div>

        {/* Use Video Sound (only shown when video set) */}
        {hasVideo && (
          <div className="flex items-center gap-2">
            <Checkbox
              id={`${type}-videoSound`}
              checked={typeConfig.useVideoSound}
              onCheckedChange={(v) => onChange({ ...typeConfig, useVideoSound: !!v })}
            />
            <Label htmlFor={`${type}-videoSound`}>Use video sound</Label>
          </div>
        )}

        {/* Sound Upload (disabled when useVideoSound is on + video set) */}
        <div className="space-y-2">
          <Label className={`flex items-center gap-1 ${hasVideo && typeConfig.useVideoSound ? 'opacity-50' : ''}`}>
            <Volume2 className="h-3 w-3" /> Sound
          </Label>
          {typeConfig.soundUrl && !(hasVideo && typeConfig.useVideoSound) ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground truncate flex-1">{typeConfig.soundUrl.split('/').pop()}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...typeConfig, soundUrl: '' })}><X className="h-3 w-3" /></Button>
            </div>
          ) : (
            <>
              <input ref={soundRef} type="file" accept="audio/*" className="hidden" onChange={handleSoundUpload} disabled={hasVideo && typeConfig.useVideoSound} />
              <Button variant="outline" size="sm" onClick={() => soundRef.current?.click()} disabled={hasVideo && typeConfig.useVideoSound}>
                <Upload className="mr-1 h-3 w-3" />{hasVideo && typeConfig.useVideoSound ? 'Disabled (video sound)' : 'Upload Sound'}
              </Button>
            </>
          )}
        </div>

        {/* Media Gap */}
        <div className="space-y-1">
          <Label>Media / Text Gap: {typeConfig.mediaGap ?? 8}px</Label>
          <Slider value={[typeConfig.mediaGap ?? 8]} onValueChange={([v]) => onChange({ ...typeConfig, mediaGap: v })} min={0} max={60} step={2} />
        </div>

        {/* Duration */}
        <div className="space-y-1">
          <Label>Duration: {typeConfig.duration}s</Label>
          <Slider value={[typeConfig.duration]} onValueChange={([v]) => onChange({ ...typeConfig, duration: v })} min={1} max={30} step={1} />
        </div>

        {/* Transition */}
        <div className="space-y-1">
          <Label>Transition</Label>
          <Select value={typeConfig.transition} onValueChange={(v) => onChange({ ...typeConfig, transition: v as Transition })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="fade">Fade</SelectItem>
              <SelectItem value="slide-up">Slide Up</SelectItem>
              <SelectItem value="slide-down">Slide Down</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export default function AlertStyleControls({ config, onChange }: AlertStyleControlsProps) {
  const { user } = useAuth();
  const updateAlertType = (type: AlertType, typeConfig: AlertTypeConfig) =>
    onChange({ ...config, alertTypes: { ...config.alertTypes, [type]: typeConfig } });

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Alert Types</CardTitle></CardHeader>
      <CardContent className="p-0 divide-y divide-border">
        {ALERT_TYPES.map((type) => (
          <AlertTypeSection
            key={type}
            type={type}
            typeConfig={config.alertTypes[type]}
            onChange={(c) => updateAlertType(type, c)}
            userId={user?.id || ''}
          />
        ))}
      </CardContent>
    </Card>
  );
}
