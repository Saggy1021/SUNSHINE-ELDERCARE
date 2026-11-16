"use client";

import { useEffect, useState } from "react";
import { Loader2, Download, Upload, FileText } from "lucide-react";

export default function AdminDocumentsPage() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const toast = ({ title, description, variant }: any) => { alert(`${title}\n${description || ''}`); };

  const [formData, setFormData] = useState({
    userId: "",
    documentType: "CONTRACT",
    file: null as File | null,
  });

  const fetchData = async () => {
    try {
      const [docRes, memRes] = await Promise.all([
        fetch("/api/admin/documents"),
        fetch("/api/admin/users?role=Member")
      ]);
      
      if (docRes.ok) setDocuments(await docRes.json());
      if (memRes.ok) setMembers(await memRes.json());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.userId || !formData.file || !formData.documentType) {
      toast({ title: "Please fill in all fields", variant: "destructive" });
      return;
    }

    setUploading(true);
    const data = new FormData();
    data.append("userId", formData.userId);
    data.append("documentType", formData.documentType);
    data.append("file", formData.file);

    try {
      const res = await fetch("/api/admin/documents", {
        method: "POST",
        body: data,
      });

      if (res.ok) {
        toast({ title: "Document uploaded successfully" });
        setFormData({ ...formData, file: null });
        fetchData();
      } else {
        const err = await res.json();
        toast({ title: "Error uploading", description: err.error, variant: "destructive" });
      }
    } catch (e: any) {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-[#091329] mb-2" />
        <span className="text-sm">Loading documents...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="pb-2 border-b border-primary/10">
        <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
          <FileText className="h-6 w-6 text-gold" /> Member Documents
        </h1>
        <p className="text-sm text-foreground/60 mt-1">Securely upload and manage private documents and contracts for members.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
            <div className="px-6 py-4 border-b-2 border-primary/10 bg-muted/40">
              <h3 className="text-xs font-bold text-primary uppercase tracking-wider">Upload Document</h3>
            </div>
            <div className="p-6">
              <form onSubmit={handleUpload} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground/70 uppercase tracking-wider">Member *</label>
                  <select
                    value={formData.userId}
                    onChange={(e) => setFormData({ ...formData, userId: e.target.value })}
                    className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground outline-none focus:border-gold focus:ring-1 focus:ring-gold transition-colors"
                  >
                    <option value="" disabled>Select member</option>
                    {members.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.email})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground/70 uppercase tracking-wider">Document Type *</label>
                  <select
                    value={formData.documentType}
                    onChange={(e) => setFormData({ ...formData, documentType: e.target.value })}
                    className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground outline-none focus:border-gold focus:ring-1 focus:ring-gold transition-colors"
                  >
                    <option value="CONTRACT">Contract</option>
                    <option value="ASSESSMENT">Assessment</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground/70 uppercase tracking-wider">File *</label>
                  <input 
                    type="file" 
                    onChange={(e) => setFormData({ ...formData, file: e.target.files?.[0] || null })}
                    key={formData.file ? 'has-file' : 'no-file'}
                    className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground file:mr-3 file:py-1 file:px-3 file:rounded-sm file:border-2 file:border-primary/20 file:text-xs file:font-bold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer outline-none focus:border-gold focus:ring-1 focus:ring-gold"
                  />
                </div>

                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full inline-flex items-center justify-center rounded-sm text-xs font-bold transition-all glass-button-primary h-10 px-4 py-2 disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
                  Upload Document
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
            <div className="px-6 py-4 border-b-2 border-primary/10 bg-muted/40 flex items-center justify-between">
              <h3 className="text-xs font-bold text-primary uppercase tracking-wider">Document Repository</h3>
              <span className="text-xs font-mono font-bold text-foreground/60">{documents.length} files</span>
            </div>
            <div className="p-6">
              <div className="space-y-4">
                {documents.length === 0 ? (
                  <div className="text-center p-8 text-foreground/50 bg-card/60 rounded-xl border border-primary/10">
                    <FileText className="w-8 h-8 mx-auto mb-2 text-gold opacity-40" />
                    No documents have been uploaded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-primary/10 border border-primary/15 rounded-xl overflow-hidden bg-card/40">
                    {documents.map(doc => (
                      <div key={doc.id} className="p-4 flex items-center justify-between hover:bg-primary/[0.03] transition-colors">
                        <div className="min-w-0 pr-4">
                          <div className="font-semibold text-primary text-sm truncate">{doc.displayName}</div>
                          <div className="flex items-center gap-2 text-xs text-foreground/60 mt-1 flex-wrap">
                            <span>{doc.user?.name || doc.user?.email}</span>
                            <span>•</span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                              {doc.documentType}
                            </span>
                            <span>•</span>
                            <span className="font-mono">{new Date(doc.createdAt).toLocaleDateString('en-GB')}</span>
                          </div>
                        </div>
                        <a 
                          href={`/api/documents/download?docId=${doc.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Download document"
                        >
                          <button className="inline-flex items-center justify-center rounded-lg text-sm font-medium transition-colors text-primary/70 hover:text-primary hover:bg-primary/10 h-9 px-3 border border-primary/20 shadow-2xs">
                            <Download className="w-4 h-4" />
                          </button>
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
