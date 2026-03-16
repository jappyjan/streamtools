import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";
import type { ChatStyleConfig } from "./TwitchChatRenderer";

interface ChatStyleControlsProps {
  style: ChatStyleConfig;
  onChange: (style: ChatStyleConfig) => void;
}

export default function ChatStyleControls({ style, onChange }: ChatStyleControlsProps) {
  const update = <K extends keyof ChatStyleConfig>(key: K, value: ChatStyleConfig[K]) => {
    onChange({ ...style, [key]: value });
  };

  return (
    <div className="space-y-4">
      {/* Message Styling */}
      <Card>
        <Collapsible defaultOpen>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Message Styling</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="space-y-2">
                <Label>Font Size: {style.fontSize}px</Label>
                <Slider
                  value={[style.fontSize]}
                  onValueChange={([v]) => update('fontSize', v)}
                  min={12}
                  max={48}
                  step={1}
                />
              </div>

              <div className="space-y-2">
                <Label>Font Family</Label>
                <Select value={style.fontFamily} onValueChange={(v: 'sans' | 'serif' | 'mono') => update('fontFamily', v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sans">Sans-serif (Poppins)</SelectItem>
                    <SelectItem value="serif">Serif (Merriweather)</SelectItem>
                    <SelectItem value="mono">Monospace (JetBrains)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Message Color</Label>
                <div className="flex gap-2">
                  <Input
                    type="color"
                    value={style.messageColor}
                    onChange={(e) => update('messageColor', e.target.value)}
                    className="w-12 h-10 p-1 cursor-pointer"
                  />
                  <Input
                    value={style.messageColor}
                    onChange={(e) => update('messageColor', e.target.value)}
                    className="flex-1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Message Spacing: {style.messageSpacing}px</Label>
                <Slider
                  value={[style.messageSpacing]}
                  onValueChange={([v]) => update('messageSpacing', v)}
                  min={0}
                  max={20}
                  step={1}
                />
              </div>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Message Background */}
      <Card>
        <Collapsible>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Message Background</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="flex items-center justify-between">
                <Label>Enable Background</Label>
                <Switch
                  checked={style.messageBgEnabled}
                  onCheckedChange={(v) => update('messageBgEnabled', v)}
                />
              </div>

              {style.messageBgEnabled && (
                <>
                  <div className="space-y-2">
                    <Label>Background Color</Label>
                    <div className="flex gap-2">
                      <Input
                        type="color"
                        value={style.messageBgColor}
                        onChange={(e) => update('messageBgColor', e.target.value)}
                        className="w-12 h-10 p-1 cursor-pointer"
                      />
                      <Input
                        value={style.messageBgColor}
                        onChange={(e) => update('messageBgColor', e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Background Opacity: {style.messageBgOpacity}%</Label>
                    <Slider
                      value={[style.messageBgOpacity]}
                      onValueChange={([v]) => update('messageBgOpacity', v)}
                      min={0}
                      max={100}
                      step={5}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Padding: {style.messagePadding}px</Label>
                    <Slider
                      value={[style.messagePadding]}
                      onValueChange={([v]) => update('messagePadding', v)}
                      min={0}
                      max={20}
                      step={1}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Border Radius: {style.messageBorderRadius}px</Label>
                    <Slider
                      value={[style.messageBorderRadius]}
                      onValueChange={([v]) => update('messageBorderRadius', v)}
                      min={0}
                      max={20}
                      step={1}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Username Styling */}
      <Card>
        <Collapsible>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Username Styling</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="flex items-center justify-between">
                <Label>Show Usernames</Label>
                <Switch
                  checked={style.showUsernames}
                  onCheckedChange={(v) => update('showUsernames', v)}
                />
              </div>

              {style.showUsernames && (
                <>
                  <div className="space-y-2">
                    <Label>Username Position</Label>
                    <Select value={style.usernameStyle} onValueChange={(v: 'inline' | 'above') => update('usernameStyle', v)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inline">Inline with message</SelectItem>
                        <SelectItem value="above">Above message</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center justify-between">
                    <Label>Bold Usernames</Label>
                    <Switch
                      checked={style.usernameBold}
                      onCheckedChange={(v) => update('usernameBold', v)}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <Label>Use Twitch User Colors</Label>
                    <Switch
                      checked={style.useUserColors}
                      onCheckedChange={(v) => update('useUserColors', v)}
                    />
                  </div>

                  {!style.useUserColors && (
                    <div className="space-y-2">
                      <Label>Default Username Color</Label>
                      <div className="flex gap-2">
                        <Input
                          type="color"
                          value={style.defaultUsernameColor}
                          onChange={(e) => update('defaultUsernameColor', e.target.value)}
                          className="w-12 h-10 p-1 cursor-pointer"
                        />
                        <Input
                          value={style.defaultUsernameColor}
                          onChange={(e) => update('defaultUsernameColor', e.target.value)}
                          className="flex-1"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Badges & Emotes */}
      <Card>
        <Collapsible>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Badges & Emotes</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="flex items-center justify-between">
                <Label>Show Badges</Label>
                <Switch
                  checked={style.showBadges}
                  onCheckedChange={(v) => update('showBadges', v)}
                />
              </div>

              {style.showBadges && (
                <div className="space-y-2">
                  <Label>Badge Size: {style.badgeSize}px</Label>
                  <Slider
                    value={[style.badgeSize]}
                    onValueChange={([v]) => update('badgeSize', v)}
                    min={12}
                    max={32}
                    step={2}
                  />
                </div>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <Label>7TV Emotes</Label>
                  <p className="text-xs text-muted-foreground">Show 7TV global and channel emotes</p>
                </div>
                <Switch
                  checked={style.show7TVEmotes}
                  onCheckedChange={(v) => update('show7TVEmotes', v)}
                />
              </div>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Animations */}
      <Card>
        <Collapsible>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Animations</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="space-y-2">
                <Label>Animation Style</Label>
                <Select 
                  value={style.animationStyle} 
                  onValueChange={(v: 'none' | 'fade' | 'slide-left' | 'slide-right' | 'slide-up') => update('animationStyle', v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="fade">Fade In</SelectItem>
                    <SelectItem value="slide-left">Slide from Left</SelectItem>
                    <SelectItem value="slide-right">Slide from Right</SelectItem>
                    <SelectItem value="slide-up">Slide Up</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {style.animationStyle !== 'none' && (
                <div className="space-y-2">
                  <Label>Animation Duration: {style.animationDuration}ms</Label>
                  <Slider
                    value={[style.animationDuration]}
                    onValueChange={([v]) => update('animationDuration', v)}
                    min={100}
                    max={1000}
                    step={50}
                  />
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Text Shadow */}
      <Card>
        <Collapsible>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Text Shadow</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="flex items-center justify-between">
                <Label>Enable Text Shadow</Label>
                <Switch
                  checked={style.textShadowEnabled}
                  onCheckedChange={(v) => update('textShadowEnabled', v)}
                />
              </div>

              {style.textShadowEnabled && (
                <>
                  <div className="space-y-2">
                    <Label>Shadow Color</Label>
                    <div className="flex gap-2">
                      <Input
                        type="color"
                        value={style.textShadowColor}
                        onChange={(e) => update('textShadowColor', e.target.value)}
                        className="w-12 h-10 p-1 cursor-pointer"
                      />
                      <Input
                        value={style.textShadowColor}
                        onChange={(e) => update('textShadowColor', e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Shadow Blur: {style.textShadowBlur}px</Label>
                    <Slider
                      value={[style.textShadowBlur]}
                      onValueChange={([v]) => update('textShadowBlur', v)}
                      min={1}
                      max={10}
                      step={1}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Layout */}
      <Card>
        <Collapsible>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="flex flex-row items-center justify-between py-3">
              <CardTitle className="text-base">Layout</CardTitle>
              <ChevronDown className="h-4 w-4" />
            </CardHeader>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-0">
              <div className="space-y-2">
                <Label>Max Messages: {style.maxMessages}</Label>
                <Slider
                  value={[style.maxMessages]}
                  onValueChange={([v]) => update('maxMessages', v)}
                  min={5}
                  max={100}
                  step={5}
                />
              </div>

              <div className="space-y-2">
                <Label>Scroll Direction</Label>
                <Select 
                  value={style.scrollDirection} 
                  onValueChange={(v: 'bottom-to-top' | 'top-to-bottom') => update('scrollDirection', v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bottom-to-top">New messages at bottom</SelectItem>
                    <SelectItem value="top-to-bottom">New messages at top</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
    </div>
  );
}
