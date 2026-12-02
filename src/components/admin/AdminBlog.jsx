import React from "react";
import { Link } from "react-router-dom";
import { Newspaper, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

// Redirects admin users to the full Newsroom CMS
export default function AdminBlog() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6">
        <Newspaper className="w-8 h-8 text-primary" />
      </div>
      <h2 className="font-heading text-3xl mb-2">Blog has moved</h2>
      <p className="text-muted-foreground text-sm max-w-md mb-8">
        The blog editor has been upgraded to the full Newsroom CMS — with a professional sports media editor, SEO scoring, AI content generation, analytics, and more.
      </p>
      <Button asChild className="bg-primary text-primary-foreground gap-2">
        <Link to="/admin/newsroom">
          <Newspaper className="w-4 h-4" /> Open Newsroom CMS <ArrowRight className="w-4 h-4" />
        </Link>
      </Button>
    </div>
  );
}