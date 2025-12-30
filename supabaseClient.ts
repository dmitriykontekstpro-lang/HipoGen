
import { createClient } from '@supabase/supabase-js';

// Подключение к предоставленному проекту Supabase
const supabaseUrl = 'https://vrovpuxinmqwidokuamj.supabase.co';
const supabaseKey = 'sb_publishable_esuzOpbtlq9rGLfQLrQY2g_a2-LQt0o';

export const supabase = createClient(supabaseUrl, supabaseKey);
