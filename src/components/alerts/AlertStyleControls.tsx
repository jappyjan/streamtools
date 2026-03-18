import { useRef, useState } from "react";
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
import type { AlertsConfig, AlertTypeConfig, AlertType, Transition, MessageStyle } from "./types";
import { ALERT_TYPES, ALERT_TYPE_LABELS, ALERT_TYPE_VARIABLES, defaultMessageStyle } from "./types";

interface AlertStyleControlsProps {
  config: AlertsConfig;
  onChange: (config: AlertsConfig) => void;
  onActiveTypeChange?: (type: AlertType | null) => void;
}

function MessageStyleSection({
  style,
  onChange,
}: {
  style: MessageStyle;
  onChange: (s: MessageStyle) => void;
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="w-full justify-between text-xs">
          Message Style <ChevronDown className="h-3 w-3" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 pt-2">
        {/* Font Size */}
        <div className="space-y-1">
          <Label className="text-xs">Font Size: {style.fontSize}px</Label>
          <Slider value={[style.fontSize]} onValueChange={([v]) => onChange({ ...style, fontSize: v })} min={8} max={72} step={1} />
        </div>

        {/* Font Family */}
        <div className="space-y-1">
          <Label className="text-xs">Font Family</Label>
          <Select value={style.fontFamily} onValueChange={(v) => onChange({ ...style, fontFamily: v })}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="inherit">System</SelectItem>
              <SelectItem value="Arial, sans-serif">Arial</SelectItem>
              <SelectItem value="Georgia, serif">Georgia</SelectItem>
              <SelectItem value="'Courier New', monospace">Courier</SelectItem>
              <SelectItem value="Impact, sans-serif">Impact</SelectItem>
              <SelectItem value="'Comic Sans MS', cursive">Comic Sans</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Colors */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Text Color</Label>
            <Input type="color" value={style.color} onChange={(e) => onChange({ ...style, color: e.target.value })} className="h-8 p-1" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Background</Label>
            <Input type="color" value={style.backgroundColor === 'transparent' ? '#000000' : style.backgroundColor} onChange={(e) => onChange({ ...style, backgroundColor: e.target.value })} className="h-8 p-1" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            checked={style.backgroundColor === 'transparent'}
            onCheckedChange={(v) => onChange({ ...style, backgroundColor: v ? 'transparent' : '#000000' })}
          />
          <Label className="text-xs">Transparent background</Label>
        </div>

        {/* Border Radius */}
        <div className="space-y-1">
          <Label className="text-xs">Rounding: {style.borderRadius}px</Label>
          <Slider value={[style.borderRadius]} onValueChange={([v]) => onChange({ ...style, borderRadius: v })} min={0} max={24} step={1} />
        </div>

        {/* Padding */}
        <div className="space-y-1">
          <Label className="text-xs">Padding: {style.padding}px</Label>
          <Slider value={[style.padding]} onValueChange={([v]) => onChange({ ...style, padding: v })} min={0} max={32} step={1} />
        </div>

        {/* Shadow */}
        <div className="space-y-1">
          <Label className="text-xs">Text Shadow</Label>
          <Input value={style.shadow} onChange={(e) => onChange({ ...style, shadow: e.target.value })} className="h-8 text-xs" placeholder="0 2px 6px rgba(0,0,0,0.8)" />
        </div>

        {/* Layer */}
        <div className="space-y-1">
          <Label className="text-xs">Layer</Label>
          <Select value={style.position} onValueChange={(v) => onChange({ ...style, position: v as 'above' | 'below' })}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="below">Below Media</SelectItem>
              <SelectItem value="above">Above Media</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* X / Y offsets */}
        <div className="space-y-1">
          <Label className="text-xs">X Offset: {style.x}px</Label>
          <Slider value={[style.x]} onValueChange={([v]) => onChange({ ...style, x: v })} min={-400} max={400} step={1} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Y Offset: {style.y}px</Label>
          <Slider value={[style.y]} onValueChange={([v]) => onChange({ ...style, y: v })} min={-400} max={400} step={1} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function AlertTypeSection({
  type,
  typeConfig,
  onChange,
  userId,
  open,
  onOpenChange,
}: {
  type: AlertType;
  typeConfig: AlertTypeConfig;
  onChange: (c: AlertTypeConfig) => void;
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const videoRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const soundRef = useRef<HTMLInputElement>(null);

  const hasVideo = !!typeConfig.videoUrl;

  const uploadFile = async (file: File): Promise<string | null> => {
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
    const url = await uploadFile(file);
    if (url) onChange({ ...typeConfig, videoUrl: url, videoName: file.name, imageUrl: '', imageName: '' });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadFile(file);
    if (url) onChange({ ...typeConfig, imageUrl: url, imageName: file.name });
  };

  const handleSoundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadFile(file);
    if (url) onChange({ ...typeConfig, soundUrl: url, soundName: file.name });
  };

  const updateMessageStyle = (ms: MessageStyle) => onChange({ ...typeConfig, messageStyle: ms });

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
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

        {/* Message Number (nthMessage only) */}
        {type === 'nthMessage' && (
          <>
            <div className="space-y-1">
              <Label>Message Number</Label>
              <Input
                type="number"
                min={1}
                value={typeConfig.messageNumber ?? 1}
                onChange={(e) => onChange({ ...typeConfig, messageNumber: Math.max(1, parseInt(e.target.value) || 1) })}
              />
              <p className="text-xs text-muted-foreground">
                {typeConfig.repeatNth
                  ? `Fire alert on every ${typeConfig.messageNumber ?? 1}${(typeConfig.messageNumber ?? 1) === 1 ? 'st' : (typeConfig.messageNumber ?? 1) === 2 ? 'nd' : (typeConfig.messageNumber ?? 1) === 3 ? 'rd' : 'th'} message of a user`
                  : `Fire alert when a user sends their ${typeConfig.messageNumber ?? 1}${(typeConfig.messageNumber ?? 1) === 1 ? 'st' : (typeConfig.messageNumber ?? 1) === 2 ? 'nd' : (typeConfig.messageNumber ?? 1) === 3 ? 'rd' : 'th'} message in the current stream`}
              </p>
            </div>
            <div className="flex items-center justify-between">
              <Label>Repeat every Nth</Label>
              <Switch checked={!!typeConfig.repeatNth} onCheckedChange={(v) => onChange({ ...typeConfig, repeatNth: v })} />
            </div>
          </>
        )}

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
              <span className="text-sm text-muted-foreground truncate flex-1">{typeConfig.videoName || typeConfig.videoUrl.split('/').pop()}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...typeConfig, videoUrl: '', videoName: '' })}><X className="h-3 w-3" /></Button>
            </div>
          ) : (
            <>
              <input ref={videoRef} type="file" accept="video/mp4,video/webm" className="hidden" onChange={handleVideoUpload} />
              <Button variant="outline" size="sm" onClick={() => videoRef.current?.click()}><Upload className="mr-1 h-3 w-3" />Upload Video</Button>
            </>
          )}
        </div>

        {/* Image Upload */}
        <div className="space-y-2">
          <Label className={`flex items-center gap-1 ${hasVideo ? 'opacity-50' : ''}`}><Image className="h-3 w-3" /> Image / GIF</Label>
          {typeConfig.imageUrl && !hasVideo ? (
            <div className="flex items-center gap-2">
              <img src={typeConfig.imageUrl} alt="" className="h-10 w-10 rounded object-cover" />
              <span className="text-sm text-muted-foreground truncate flex-1">{typeConfig.imageName || typeConfig.imageUrl.split('/').pop()}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...typeConfig, imageUrl: '', imageName: '' })}><X className="h-3 w-3" /></Button>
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

        {/* Use Video Sound */}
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

        {/* Sound Upload */}
        <div className="space-y-2">
          <Label className={`flex items-center gap-1 ${hasVideo && typeConfig.useVideoSound ? 'opacity-50' : ''}`}>
            <Volume2 className="h-3 w-3" /> Sound
          </Label>
          {typeConfig.soundUrl && !(hasVideo && typeConfig.useVideoSound) ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground truncate flex-1">{typeConfig.soundName || typeConfig.soundUrl.split('/').pop()}</span>
              <Button variant="ghost" size="sm" onClick={() => onChange({ ...typeConfig, soundUrl: '', soundName: '' })}><X className="h-3 w-3" /></Button>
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

        {/* Media Size */}
        <div className="space-y-1">
          <Label>Media Width: {typeConfig.mediaWidth}px</Label>
          <Slider value={[typeConfig.mediaWidth]} onValueChange={([v]) => onChange({ ...typeConfig, mediaWidth: v })} min={50} max={800} step={5} />
        </div>
        <div className="space-y-1">
          <Label>Media Height: {typeConfig.mediaHeight}px</Label>
          <Slider value={[typeConfig.mediaHeight]} onValueChange={([v]) => onChange({ ...typeConfig, mediaHeight: v })} min={50} max={800} step={5} />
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

        {/* Element Delays */}
        <div className="space-y-1">
          <Label>Media Delay: {((typeConfig.mediaDelay ?? 0) / 1000).toFixed(1)}s</Label>
          <Slider value={[typeConfig.mediaDelay ?? 0]} onValueChange={([v]) => onChange({ ...typeConfig, mediaDelay: v })} min={0} max={5000} step={100} />
        </div>
        <div className="space-y-1">
          <Label>Sound Delay: {((typeConfig.soundDelay ?? 0) / 1000).toFixed(1)}s</Label>
          <Slider value={[typeConfig.soundDelay ?? 0]} onValueChange={([v]) => onChange({ ...typeConfig, soundDelay: v })} min={0} max={5000} step={100} />
        </div>
        <div className="space-y-1">
          <Label>Message Delay: {((typeConfig.messageDelay ?? 0) / 1000).toFixed(1)}s</Label>
          <Slider value={[typeConfig.messageDelay ?? 0]} onValueChange={([v]) => onChange({ ...typeConfig, messageDelay: v })} min={0} max={5000} step={100} />
        </div>

        {/* Message Style */}
        <MessageStyleSection
          style={typeConfig.messageStyle ?? defaultMessageStyle()}
          onChange={updateMessageStyle}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

export default function AlertStyleControls({ config, onChange, onActiveTypeChange }: AlertStyleControlsProps) {
  const { user } = useAuth();
  const [openType, setOpenType] = useState<AlertType | null>(null);

  const handleOpenChange = (type: AlertType, open: boolean) => {
    const next = open ? type : null;
    setOpenType(next);
    onActiveTypeChange?.(next);
  };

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
            open={openType === type}
            onOpenChange={(open) => handleOpenChange(type, open)}
          />
        ))}
      </CardContent>
    </Card>
  );
}
