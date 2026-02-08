import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Copy, Plus, Trash2, ChevronUp, ChevronDown, Type, Image, Sparkles, Upload, Loader2 } from "lucide-react";
import SceneWidget, { SceneConfig as SceneConfigType } from "@/components/SceneWidget";
import { BackgroundConfig, BackgroundType, ParticleType, GeometricType, WaveType } from "@/components/scene/backgrounds";
import { AnimatedImageConfig, ImageAnimationType } from "@/components/scene/AnimatedImage";
import { TextElementConfig, TextAnimation } from "@/components/scene/TextElement";

interface WidgetData {
  id: string;
  name: string;
  type: string;
  config: SceneConfigType;
}

const defaultBackground: BackgroundConfig = {
  type: 'none',
  particleType: 'stars',
  geometricType: 'wireframe-cube',
  waveType: 'waves',
  color: '#8b5cf6',
  color2: '#06b6d4',
  speed: 1,
  particleCount: 500,
  particleSize: 2,
  scale: 1,
};

const defaultConfig: SceneConfigType = {
  background: defaultBackground,
  images: [],
  texts: [],
};

export default function SceneConfig() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [widget, setWidget] = useState<WidgetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState("background");
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragType, setDragType] = useState<'text' | 'image' | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!user) { navigate("/auth"); return; }
    fetchWidget();
  }, [user, id, navigate]);

  const fetchWidget = async () => {
    try {
      const { data, error } = await supabase.from("widgets").select("*").eq("id", id).single();
      if (error) throw error;
      const rawConfig = data.config as any;
      const config: SceneConfigType = {
        background: rawConfig?.background || defaultBackground,
        images: rawConfig?.images || [],
        texts: rawConfig?.texts || [],
      };
      setWidget({ ...data, config } as WidgetData);
    } catch (err) {
      toast({ variant: "destructive", title: "Error", description: "Failed to load widget" });
      navigate("/dashboard");
    } finally { setLoading(false); }
  };

  const saveConfig = useCallback(async (newConfig: SceneConfigType) => {
    if (!widget) return;
    try {
      await supabase.from("widgets").update({ config: newConfig as any, updated_at: new Date().toISOString() }).eq("id", id);
    } catch (err) {
      toast({ variant: "destructive", title: "Error", description: "Failed to save changes" });
    }
  }, [widget, id, toast]);

  const handleConfigChange = useCallback((updates: Partial<SceneConfigType>) => {
    if (!widget) return;
    const newConfig = { ...widget.config, ...updates };
    setWidget({ ...widget, config: newConfig });
    saveConfig(newConfig);
  }, [widget, saveConfig]);

  const handleBackgroundChange = useCallback((updates: Partial<BackgroundConfig>) => {
    if (!widget) return;
    const newBackground = { ...widget.config.background, ...updates };
    handleConfigChange({ background: newBackground });
  }, [widget, handleConfigChange]);

  const copyOverlayUrl = () => {
    navigator.clipboard.writeText(`${window.location.origin}/overlay/${id}`);
    toast({ title: "Copied!", description: "Overlay URL copied to clipboard" });
  };

  const handleNameChange = async (name: string) => {
    if (!widget) return;
    setWidget({ ...widget, name });
    await supabase.from("widgets").update({ name }).eq("id", id);
  };

  // Image management
  const addImage = () => {
    const newImage: AnimatedImageConfig = {
      id: crypto.randomUUID(),
      src: '',
      width: 100,
      height: 100,
      x: 50,
      y: 50,
      zIndex: (widget?.config.images.length || 0) + 1,
      animation: 'none',
      speed: 1,
      opacity: 1,
    };
    const newImages = [...(widget?.config.images || []), newImage];
    handleConfigChange({ images: newImages });
    setSelectedImageId(newImage.id);
    setSelectedTab("images");
  };

  const updateImage = (imageId: string, updates: Partial<AnimatedImageConfig>) => {
    if (!widget) return;
    const newImages = widget.config.images.map(img => 
      img.id === imageId ? { ...img, ...updates } : img
    );
    handleConfigChange({ images: newImages });
  };

  const deleteImage = async (imageId: string) => {
    if (!widget) return;
    const image = widget.config.images.find(img => img.id === imageId);
    
    // Delete from storage if it's an uploaded image
    if (image?.src?.includes('scene-images') && user) {
      const path = image.src.split('/scene-images/')[1];
      if (path) {
        await supabase.storage.from('scene-images').remove([path]);
      }
    }
    
    const newImages = widget.config.images.filter(img => img.id !== imageId);
    handleConfigChange({ images: newImages });
    if (selectedImageId === imageId) setSelectedImageId(null);
  };

  const handleFileUpload = async (file: File, imageId: string) => {
    if (!user) return;
    
    setUploading(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${crypto.randomUUID()}.${fileExt}`;
      const filePath = `${user.id}/${fileName}`;
      
      const { error: uploadError } = await supabase.storage
        .from('scene-images')
        .upload(filePath, file);
      
      if (uploadError) throw uploadError;
      
      const { data: { publicUrl } } = supabase.storage
        .from('scene-images')
        .getPublicUrl(filePath);
      
      updateImage(imageId, { src: publicUrl });
      toast({ title: "Success", description: "Image uploaded successfully" });
    } catch (err) {
      console.error('Upload error:', err);
      toast({ variant: "destructive", title: "Error", description: "Failed to upload image" });
    } finally {
      setUploading(false);
    }
  };

  const moveImageLayer = (imageId: string, direction: 'up' | 'down') => {
    if (!widget) return;
    const images = [...widget.config.images];
    const idx = images.findIndex(i => i.id === imageId);
    if (direction === 'up' && idx < images.length - 1) {
      [images[idx].zIndex, images[idx + 1].zIndex] = [images[idx + 1].zIndex, images[idx].zIndex];
    } else if (direction === 'down' && idx > 0) {
      [images[idx].zIndex, images[idx - 1].zIndex] = [images[idx - 1].zIndex, images[idx].zIndex];
    }
    handleConfigChange({ images });
  };

  // Text management
  const addText = () => {
    const newText: TextElementConfig = {
      id: crypto.randomUUID(),
      text: 'New Text',
      x: 50,
      y: 50,
      fontSize: 32,
      fontColor: '#ffffff',
      fontFamily: 'Arial, sans-serif',
      fontWeight: '400',
      zIndex: 100 + (widget?.config.texts.length || 0),
      animation: 'none',
      opacity: 1,
    };
    const newTexts = [...(widget?.config.texts || []), newText];
    handleConfigChange({ texts: newTexts });
    setSelectedTextId(newText.id);
    setSelectedTab("texts");
  };

  const updateText = (textId: string, updates: Partial<TextElementConfig>) => {
    if (!widget) return;
    const newTexts = widget.config.texts.map(txt => 
      txt.id === textId ? { ...txt, ...updates } : txt
    );
    handleConfigChange({ texts: newTexts });
  };

  const deleteText = (textId: string) => {
    if (!widget) return;
    const newTexts = widget.config.texts.filter(txt => txt.id !== textId);
    handleConfigChange({ texts: newTexts });
    if (selectedTextId === textId) setSelectedTextId(null);
  };

  const moveTextLayer = (textId: string, direction: 'up' | 'down') => {
    if (!widget) return;
    const texts = [...widget.config.texts];
    const idx = texts.findIndex(t => t.id === textId);
    if (direction === 'up' && idx < texts.length - 1) {
      [texts[idx].zIndex, texts[idx + 1].zIndex] = [texts[idx + 1].zIndex, texts[idx].zIndex];
    } else if (direction === 'down' && idx > 0) {
      [texts[idx].zIndex, texts[idx - 1].zIndex] = [texts[idx - 1].zIndex, texts[idx].zIndex];
    }
    handleConfigChange({ texts });
  };

  // Drag positioning for text
  const handlePreviewClick = (e: React.MouseEvent) => {
    if (!previewRef.current || !isDragging) return;
    const rect = previewRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    
    if (dragType === 'text' && selectedTextId) {
      updateText(selectedTextId, { x, y });
    }
    setIsDragging(false);
    setDragType(null);
  };

  const selectedImage = widget?.config.images.find(i => i.id === selectedImageId);
  const selectedText = widget?.config.texts.find(t => t.id === selectedTextId);

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><p className="text-muted-foreground">Loading...</p></div>;
  }

  if (!widget) return null;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border sticky top-0 bg-background z-10">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Button variant="ghost" onClick={() => navigate("/dashboard")}><ArrowLeft className="h-4 w-4" /></Button>
            <Input value={widget.name} onChange={(e) => handleNameChange(e.target.value)} className="text-xl font-bold bg-transparent border-none w-64" />
          </div>
          <Button variant="outline" onClick={copyOverlayUrl}><Copy className="mr-2 h-4 w-4" />Copy Overlay URL</Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Preview */}
          <Card className="order-1 lg:order-2">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between">
                Preview
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={addImage}><Image className="h-4 w-4 mr-1" />Add Image</Button>
                  <Button size="sm" variant="outline" onClick={addText}><Type className="h-4 w-4 mr-1" />Add Text</Button>
                </div>
              </CardTitle>
              <CardDescription>
                {isDragging ? "Click on the preview to place the element" : "Live preview of your scene"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div 
                ref={previewRef}
                className={`relative aspect-video bg-black rounded-lg overflow-hidden ${isDragging ? 'cursor-crosshair ring-2 ring-primary' : ''}`}
                onClick={handlePreviewClick}
              >
                <SceneWidget config={widget.config} isPreview={true} />
              </div>
            </CardContent>
          </Card>

          {/* Configuration */}
          <div className="order-2 lg:order-1 space-y-4">
            <Tabs value={selectedTab} onValueChange={setSelectedTab}>
              <TabsList className="w-full">
                <TabsTrigger value="background" className="flex-1"><Sparkles className="h-4 w-4 mr-1" />Background</TabsTrigger>
                <TabsTrigger value="images" className="flex-1"><Image className="h-4 w-4 mr-1" />Images ({widget.config.images.length})</TabsTrigger>
                <TabsTrigger value="texts" className="flex-1"><Type className="h-4 w-4 mr-1" />Texts ({widget.config.texts.length})</TabsTrigger>
              </TabsList>

              {/* Background Tab */}
              <TabsContent value="background">
                <Card>
                  <CardHeader>
                    <CardTitle>Animated Background</CardTitle>
                    <CardDescription>Choose a Three.js animated background</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Background Type</Label>
                      <Select value={widget.config.background.type} onValueChange={(v: BackgroundType) => handleBackgroundChange({ type: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          <SelectItem value="particles">Particles</SelectItem>
                          <SelectItem value="geometric">Geometric</SelectItem>
                          <SelectItem value="wave">Wave/Fluid</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {widget.config.background.type === 'particles' && (
                      <>
                        <div className="space-y-2">
                          <Label>Particle Style</Label>
                          <Select value={widget.config.background.particleType} onValueChange={(v: ParticleType) => handleBackgroundChange({ particleType: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="stars">Stars</SelectItem>
                              <SelectItem value="snow">Snow</SelectItem>
                              <SelectItem value="confetti">Confetti</SelectItem>
                              <SelectItem value="bubbles">Bubbles</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Particle Count: {widget.config.background.particleCount}</Label>
                          <Slider value={[widget.config.background.particleCount || 500]} min={100} max={2000} step={100} onValueChange={([v]) => handleBackgroundChange({ particleCount: v })} />
                        </div>
                        <div className="space-y-2">
                          <Label>Particle Size: {widget.config.background.particleSize}</Label>
                          <Slider value={[widget.config.background.particleSize || 2]} min={1} max={10} step={0.5} onValueChange={([v]) => handleBackgroundChange({ particleSize: v })} />
                        </div>
                      </>
                    )}

                    {widget.config.background.type === 'geometric' && (
                      <>
                        <div className="space-y-2">
                          <Label>Shape Type</Label>
                          <Select value={widget.config.background.geometricType} onValueChange={(v: GeometricType) => handleBackgroundChange({ geometricType: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="wireframe-cube">Wireframe Cube</SelectItem>
                              <SelectItem value="torus">Torus</SelectItem>
                              <SelectItem value="icosahedron">Icosahedron</SelectItem>
                              <SelectItem value="rings">Rings</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Scale: {widget.config.background.scale?.toFixed(1)}</Label>
                          <Slider value={[widget.config.background.scale || 1]} min={0.5} max={3} step={0.1} onValueChange={([v]) => handleBackgroundChange({ scale: v })} />
                        </div>
                      </>
                    )}

                    {widget.config.background.type === 'wave' && (
                      <>
                        <div className="space-y-2">
                          <Label>Wave Style</Label>
                          <Select value={widget.config.background.waveType} onValueChange={(v: WaveType) => handleBackgroundChange({ waveType: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="waves">Waves</SelectItem>
                              <SelectItem value="blob">Blob</SelectItem>
                              <SelectItem value="gradient">Gradient</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Second Color</Label>
                          <Input type="color" value={widget.config.background.color2 || '#06b6d4'} onChange={(e) => handleBackgroundChange({ color2: e.target.value })} />
                        </div>
                      </>
                    )}

                    {widget.config.background.type !== 'none' && (
                      <>
                        <div className="space-y-2">
                          <Label>Primary Color</Label>
                          <Input type="color" value={widget.config.background.color || '#8b5cf6'} onChange={(e) => handleBackgroundChange({ color: e.target.value })} />
                        </div>
                        <div className="space-y-2">
                          <Label>Speed: {widget.config.background.speed?.toFixed(1)}</Label>
                          <Slider value={[widget.config.background.speed || 1]} min={0.1} max={3} step={0.1} onValueChange={([v]) => handleBackgroundChange({ speed: v })} />
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Images Tab */}
              <TabsContent value="images">
                <Card>
                  <CardHeader>
                    <CardTitle>Animated Images</CardTitle>
                    <CardDescription>Add images with DVD bounce, float, or spin animations</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {widget.config.images.length === 0 ? (
                      <p className="text-muted-foreground text-center py-4">No images added yet. Click "Add Image" above.</p>
                    ) : (
                      <div className="space-y-2">
                        {widget.config.images.sort((a, b) => b.zIndex - a.zIndex).map((img) => (
                          <div key={img.id} className={`flex items-center gap-2 p-2 rounded border ${selectedImageId === img.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
                            <Button variant="ghost" size="sm" onClick={() => setSelectedImageId(selectedImageId === img.id ? null : img.id)}>
                              <Image className="h-4 w-4" />
                            </Button>
                            <span className="flex-1 truncate text-sm">{img.src ? img.src.split('/').pop() : 'No image'}</span>
                            <Button variant="ghost" size="icon" onClick={() => moveImageLayer(img.id, 'up')}><ChevronUp className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" onClick={() => moveImageLayer(img.id, 'down')}><ChevronDown className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" onClick={() => deleteImage(img.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedImage && (
                      <div className="border-t pt-4 space-y-4">
                        <h4 className="font-medium">Edit Image</h4>
                        
                        {/* File Upload */}
                        <div className="space-y-2">
                          <Label>Upload Image</Label>
                          <div className="flex gap-2">
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleFileUpload(file, selectedImage.id);
                              }}
                            />
                            <Button 
                              variant="outline" 
                              className="flex-1"
                              onClick={() => fileInputRef.current?.click()}
                              disabled={uploading}
                            >
                              {uploading ? (
                                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Uploading...</>
                              ) : (
                                <><Upload className="mr-2 h-4 w-4" />Choose File</>
                              )}
                            </Button>
                          </div>
                        </div>
                        
                        {/* URL Input */}
                        <div className="space-y-2">
                          <Label>Or paste Image URL</Label>
                          <Input value={selectedImage.src} onChange={(e) => updateImage(selectedImage.id, { src: e.target.value })} placeholder="https://example.com/image.png" />
                        </div>
                        
                        {/* Image Preview */}
                        {selectedImage.src && (
                          <div className="space-y-2">
                            <Label>Preview</Label>
                            <div className="border rounded-lg p-2 bg-muted/50">
                              <img 
                                src={selectedImage.src} 
                                alt="Preview" 
                                className="max-h-32 mx-auto object-contain"
                                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                              />
                            </div>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>Width: {selectedImage.width}px</Label>
                            <Slider value={[selectedImage.width]} min={20} max={500} onValueChange={([v]) => updateImage(selectedImage.id, { width: v })} />
                          </div>
                          <div className="space-y-2">
                            <Label>Height: {selectedImage.height}px</Label>
                            <Slider value={[selectedImage.height]} min={20} max={500} onValueChange={([v]) => updateImage(selectedImage.id, { height: v })} />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>X Position: {selectedImage.x}px</Label>
                            <Slider value={[selectedImage.x]} min={0} max={1920} onValueChange={([v]) => updateImage(selectedImage.id, { x: v })} />
                          </div>
                          <div className="space-y-2">
                            <Label>Y Position: {selectedImage.y}px</Label>
                            <Slider value={[selectedImage.y]} min={0} max={1080} onValueChange={([v]) => updateImage(selectedImage.id, { y: v })} />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label>Animation</Label>
                          <Select value={selectedImage.animation} onValueChange={(v: ImageAnimationType) => updateImage(selectedImage.id, { animation: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">None</SelectItem>
                              <SelectItem value="dvd-bounce">DVD Bounce</SelectItem>
                              <SelectItem value="float">Float/Drift</SelectItem>
                              <SelectItem value="spin">Spin/Rotate</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Animation Speed: {selectedImage.speed.toFixed(1)}</Label>
                          <Slider value={[selectedImage.speed]} min={0.1} max={5} step={0.1} onValueChange={([v]) => updateImage(selectedImage.id, { speed: v })} />
                        </div>
                        <div className="space-y-2">
                          <Label>Opacity: {(selectedImage.opacity * 100).toFixed(0)}%</Label>
                          <Slider value={[selectedImage.opacity]} min={0.1} max={1} step={0.05} onValueChange={([v]) => updateImage(selectedImage.id, { opacity: v })} />
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Texts Tab */}
              <TabsContent value="texts">
                <Card>
                  <CardHeader>
                    <CardTitle>Text Elements</CardTitle>
                    <CardDescription>Add freely positioned text with animations</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {widget.config.texts.length === 0 ? (
                      <p className="text-muted-foreground text-center py-4">No text elements yet. Click "Add Text" above.</p>
                    ) : (
                      <div className="space-y-2">
                        {widget.config.texts.sort((a, b) => b.zIndex - a.zIndex).map((txt) => (
                          <div key={txt.id} className={`flex items-center gap-2 p-2 rounded border ${selectedTextId === txt.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
                            <Button variant="ghost" size="sm" onClick={() => setSelectedTextId(selectedTextId === txt.id ? null : txt.id)}>
                              <Type className="h-4 w-4" />
                            </Button>
                            <span className="flex-1 truncate text-sm">{txt.text}</span>
                            <Button variant="ghost" size="icon" onClick={() => moveTextLayer(txt.id, 'up')}><ChevronUp className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" onClick={() => moveTextLayer(txt.id, 'down')}><ChevronDown className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" onClick={() => deleteText(txt.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedText && (
                      <div className="border-t pt-4 space-y-4">
                        <h4 className="font-medium">Edit Text</h4>
                        <div className="space-y-2">
                          <Label>Text Content</Label>
                          <Input value={selectedText.text} onChange={(e) => updateText(selectedText.id, { text: e.target.value })} />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>X Position: {selectedText.x.toFixed(0)}%</Label>
                            <Slider value={[selectedText.x]} min={0} max={100} onValueChange={([v]) => updateText(selectedText.id, { x: v })} />
                          </div>
                          <div className="space-y-2">
                            <Label>Y Position: {selectedText.y.toFixed(0)}%</Label>
                            <Slider value={[selectedText.y]} min={0} max={100} onValueChange={([v]) => updateText(selectedText.id, { y: v })} />
                          </div>
                        </div>
                        <Button variant="outline" size="sm" className="w-full" onClick={() => { setIsDragging(true); setDragType('text'); }}>
                          Click to Position on Preview
                        </Button>
                        <div className="space-y-2">
                          <Label>Font Size: {selectedText.fontSize}px</Label>
                          <Slider value={[selectedText.fontSize]} min={12} max={200} onValueChange={([v]) => updateText(selectedText.id, { fontSize: v })} />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label>Font Color</Label>
                            <Input type="color" value={selectedText.fontColor} onChange={(e) => updateText(selectedText.id, { fontColor: e.target.value })} />
                          </div>
                          <div className="space-y-2">
                            <Label>Font Weight</Label>
                            <Select value={selectedText.fontWeight} onValueChange={(v) => updateText(selectedText.id, { fontWeight: v })}>
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="300">Light</SelectItem>
                                <SelectItem value="400">Normal</SelectItem>
                                <SelectItem value="600">Semi Bold</SelectItem>
                                <SelectItem value="700">Bold</SelectItem>
                                <SelectItem value="900">Black</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label>Font Family</Label>
                          <Select value={selectedText.fontFamily} onValueChange={(v) => updateText(selectedText.id, { fontFamily: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Arial, sans-serif">Arial</SelectItem>
                              <SelectItem value="'Times New Roman', serif">Times New Roman</SelectItem>
                              <SelectItem value="'Courier New', monospace">Courier New</SelectItem>
                              <SelectItem value="Georgia, serif">Georgia</SelectItem>
                              <SelectItem value="Verdana, sans-serif">Verdana</SelectItem>
                              <SelectItem value="'Comic Sans MS', cursive">Comic Sans MS</SelectItem>
                              <SelectItem value="Impact, sans-serif">Impact</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Animation</Label>
                          <Select value={selectedText.animation} onValueChange={(v: TextAnimation) => updateText(selectedText.id, { animation: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">None</SelectItem>
                              <SelectItem value="fade-pulse">Pulse</SelectItem>
                              <SelectItem value="bounce">Bounce</SelectItem>
                              <SelectItem value="glow">Glow</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-2">
                          <Label>Opacity: {(selectedText.opacity * 100).toFixed(0)}%</Label>
                          <Slider value={[selectedText.opacity]} min={0.1} max={1} step={0.05} onValueChange={([v]) => updateText(selectedText.id, { opacity: v })} />
                        </div>
                        <div className="space-y-2">
                          <Label>Text Shadow</Label>
                          <Input value={selectedText.textShadow || ''} onChange={(e) => updateText(selectedText.id, { textShadow: e.target.value })} placeholder="2px 2px 4px rgba(0,0,0,0.5)" />
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}
