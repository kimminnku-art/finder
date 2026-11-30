import {handleApi} from '../../server/api';
export const onRequest=(context:{request:Request;env:import('../../server/adapters/naver').NaverEnv & {RATE_LIMITER?:import('../../server/rate-limit').RateBinding}})=>handleApi(context.request,context.env);
