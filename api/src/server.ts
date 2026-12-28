import app from './app';

const port = Number(process.env.PORT) || 3441;

app.listen(port, (error) => {
  if (error) throw error;
  console.log(`The API of Code Blue listens on http://localhost:${port}`);
});
