from PIL import Image, ImageDraw, ImageFont
S = 1024; im = Image.new('RGB', (S, S), '#2563eb'); d = ImageDraw.Draw(im); f = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 330)
d.text((S / 2, S * .33), '끝말', font=f, fill='#fff', anchor='mm'); d.text((S / 2, S * .67), '잇기', font=f, fill='#fff', anchor='mm')
for n in (512, 192): im.resize((n, n), Image.LANCZOS).save(f'icon-{n}.png')
im.resize((256, 256), Image.LANCZOS).save('kkeutmal.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
