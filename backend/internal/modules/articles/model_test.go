package articles

import (
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/lib/pq"
)

func TestSlugContract(t *testing.T) {
	for _, tc := range []struct{ input, want string }{{" News-Item ", "news-item"}, {"ABC", "abc"}} {
		got, err := canonicalSlug(tc.input, 120)
		if err != nil || got != tc.want {
			t.Fatalf("%q => %q, %v", tc.input, got, err)
		}
	}
	for _, input := range []string{"", "bad slug", "a--b", "-bad", "bad-", "K", "uñicode", "a_b"} {
		if _, err := canonicalSlug(input, 120); !errors.Is(err, ErrInvalid) {
			t.Fatalf("accepted %q", input)
		}
	}
}

func TestPostgreSQLErrorMappingBothDrivers(t *testing.T) {
	for _, tc := range []struct {
		code, constraint string
		want             error
	}{
		{"23505", "articles_slug_key", ErrConflict},
		{"23505", "article_categories_slug_key", ErrConflict},
		{"23503", "articles_category_id_fkey", ErrTransition},
	} {
		if !errors.Is(mapDB(&pq.Error{Code: pq.ErrorCode(tc.code), Constraint: tc.constraint}), tc.want) ||
			!errors.Is(mapDB(&pgconn.PgError{Code: tc.code, ConstraintName: tc.constraint}), tc.want) {
			t.Fatalf("driver mapping failed for %s/%s", tc.code, tc.constraint)
		}
	}
	for _, err := range []error{
		&pq.Error{Code: "23505", Constraint: "other_unique_key"},
		&pgconn.PgError{Code: "23503", ConstraintName: "other_fkey"},
	} {
		if errors.Is(mapDB(err), ErrConflict) || errors.Is(mapDB(err), ErrTransition) {
			t.Fatal("unrelated database constraint treated as Articles domain error")
		}
	}
}

func TestValidation(t *testing.T) {
	a := ArticleInput{Title: " Demo ", Slug: " New-Post ", Body: " Body ", Summary: " Summary "}
	if err := normalizeArticle(&a); err != nil || a.Slug != "new-post" || a.Title != "Demo" || a.Body != "<p>Body</p>" {
		t.Fatal(a, err)
	}
	a.Body = " "
	if err := normalizeArticle(&a); !errors.Is(err, ErrInvalid) {
		t.Fatal("empty body accepted")
	}
	c := CategoryInput{Name: " Blog ", Slug: " BLOG "}
	if err := normalizeCategory(&c); err != nil || c.Slug != "blog" || c.Status != "active" {
		t.Fatal(c, err)
	}
	for _, f := range []Filter{{Page: 0, PageSize: 20}, {Page: 1, PageSize: 51}, {Page: 1, PageSize: 20, Status: "hidden"}, {Page: 1, PageSize: 20, CategoryID: "bad"}} {
		if err := validateFilter(f); !errors.Is(err, ErrInvalid) {
			t.Fatal(f)
		}
	}
}

func TestArticleBodyRichTextSanitization(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want []string
		deny []string
	}{
		{
			name: "allowed formatting",
			in:   `<h2>Heading</h2><p><strong>Bold</strong> and <em>italic</em></p><ul><li>One</li></ul><blockquote>Quote</blockquote><pre><code>code</code></pre>`,
			want: []string{"<h2>Heading</h2>", "<strong>Bold</strong>", "<em>italic</em>", "<ul><li>One</li></ul>", "<blockquote>Quote</blockquote>", "<pre><code>code</code></pre>"},
		},
		{
			name: "plain text compatibility",
			in:   "First line\n\nSecond <unsafe> line",
			want: []string{"<p>First line</p>", "<p>Second &lt;unsafe&gt; line</p>"},
		},
		{
			name: "unsafe active content",
			in:   `<p onclick="alert(1)">Safe<script>alert(2)</script><style>body{display:none}</style><iframe src="https://example.test"></iframe><img src=x onerror=alert(3)></p>`,
			want: []string{"<p>Safe</p>"},
			deny: []string{"script", "style", "iframe", "img", "onclick", "onerror"},
		},
		{
			name: "unsafe link protocol",
			in:   `<p><a href="javascript:alert(1)">bad</a><a href="/relative">relative</a><a href="https://example.test/path">good</a><a href="mailto:admin@example.test">mail</a></p>`,
			want: []string{`href="https://example.test/path"`, `href="mailto:admin@example.test"`, `rel="noreferrer noopener"`, `target="_blank"`},
			deny: []string{"javascript:", `href="/relative"`},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := sanitizeArticleBody(tc.in)
			if !ok {
				t.Fatal("body rejected")
			}
			for _, want := range tc.want {
				if !strings.Contains(got, want) {
					t.Fatalf("missing %q in %q", want, got)
				}
			}
			for _, deny := range tc.deny {
				if strings.Contains(got, deny) {
					t.Fatalf("unsafe %q remained in %q", deny, got)
				}
			}
		})
	}
}

func TestArticleBodyMarkupOnlyIsRejected(t *testing.T) {
	for _, body := range []string{"<p></p>", "<p><br></p>", "<script>alert(1)</script>"} {
		input := ArticleInput{Title: "Title", Slug: "title", Body: body}
		if err := normalizeArticle(&input); !errors.Is(err, ErrInvalid) {
			t.Fatalf("accepted empty rich text %q", body)
		}
	}
}

func TestArticleBodyLimitAppliesAfterSanitization(t *testing.T) {
	body := "<p>" + strings.Repeat("a", 100000) + "</p>"
	input := ArticleInput{Title: "Title", Slug: "title", Body: body}
	if err := normalizeArticle(&input); !errors.Is(err, ErrInvalid) {
		t.Fatal("accepted sanitized body above the size limit")
	}
}
