import {MAX_IMAGE_BYTES} from './config';
export function validateImageFile(file){if(!file)return 'Please choose a cover image.';if(!/^image\//.test(file.type))return 'Choose an image file.';if(file.size>MAX_IMAGE_BYTES)return 'Cover image must be 25 MB or smaller.';return null;}
