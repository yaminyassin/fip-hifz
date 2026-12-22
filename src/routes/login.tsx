import { createFileRoute } from '@tanstack/react-router';
import { Login } from '@/components/ui/Login';

export const Route = createFileRoute('/login')({
    component: Login,
}); 