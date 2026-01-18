-- Rename seed_prompt to theme_prompt and add style_prompt
alter table public.coloring_books 
rename column seed_prompt to theme_prompt;

alter table public.coloring_books
add column style_prompt text;
